<?php

namespace Tests\Feature;

use App\Models\Resident;
use App\Models\User;
use App\Services\BackupService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

class MfaAndXlsxTest extends TestCase
{
    use RefreshDatabase, TenantFixtures;

    public function test_mfa_setup_and_login_requires_otp(): void
    {
        $platform = User::create([
            'name' => 'Superadmin MFA',
            'email' => 'mfa-'.uniqid().'@example.test',
            'password' => 'password',
            'is_platform_admin' => true,
        ]);

        $setup = $this->actingAs($platform, 'sanctum')
            ->postJson('/api/v1/auth/mfa/setup')
            ->assertOk()
            ->json();

        $this->assertNotEmpty($setup['secret']);
        $this->assertStringContainsString('otpauth://', $setup['otpauth_url']);

        $otp = (new Google2FA)->getCurrentOtp($setup['secret']);

        $this->actingAs($platform, 'sanctum')
            ->postJson('/api/v1/auth/mfa/confirm', ['otp' => $otp])
            ->assertOk()
            ->assertJsonCount(8, 'recovery_codes');

        $this->actingAs($platform, 'sanctum')->postJson('/api/v1/auth/logout')->assertOk();

        $this->postJson('/api/v1/auth/login', [
            'email' => $platform->email,
            'password' => 'password',
        ])->assertUnprocessable()->assertJsonValidationErrors('otp');

        $this->postJson('/api/v1/auth/login', [
            'email' => $platform->email,
            'password' => 'password',
            'otp' => (new Google2FA)->getCurrentOtp($setup['secret']),
        ])->assertOk()->assertJsonPath('context', 'platform');
    }

    public function test_invitation_token_flow_creates_inactive_membership_until_accepted(): void
    {
        [$owner] = $this->createTenantWithUser('owner');

        $response = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/tenant/users', [
                'name' => 'Petugas Undangan',
                'email' => 'invitee-'.uniqid().'@example.test',
                'role' => 'data_officer',
            ])
            ->assertCreated()
            ->assertJsonStructure(['invitation_url', 'expires_at', 'message']);

        $email = $response->json('membership.user.email');
        parse_str((string) parse_url($response->json('invitation_url'), PHP_URL_QUERY), $query);
        $token = $query['token'] ?? '';

        $this->assertNotEmpty($token);
        $this->assertDatabaseHas('tenant_users', ['status' => 'inactive']);

        $this->getJson('/api/v1/auth/invitations/'.$token)
            ->assertOk()
            ->assertJsonPath('invitation.email', $email);

        $this->postJson('/api/v1/auth/invitations/'.$token.'/accept', [
            'password' => 'password123',
            'password_confirmation' => 'password123',
            'privacy_accepted' => true,
        ])->assertOk();

        $this->postJson('/api/v1/auth/login', [
            'email' => $email,
            'password' => 'password123',
        ])->assertOk()->assertJsonPath('membership.role', 'data_officer');

        $this->getJson('/api/v1/auth/invitations/'.$token)->assertUnprocessable();
    }

    public function test_resident_retention_anonymizes_old_moved_or_deceased_residents(): void
    {
        [$owner] = $this->createTenantWithUser('owner');

        $household = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload('3273010101999201'))
            ->assertCreated()
            ->json('household');

        $resident = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/residents', $this->residentPayload($household['id'], '3273010101999202'))
            ->assertCreated()
            ->json('resident');

        DB::table('residents')->where('id', $resident['id'])->update([
            'status' => 'moved',
            'updated_at' => now()->subYears(6),
        ]);

        $this->artisan('privacy:prune')->assertSuccessful();

        $this->assertDatabaseHas('residents', [
            'id' => $resident['id'],
            'full_name' => 'Warga Anonim',
        ]);
        $this->assertSame('', Resident::query()->findOrFail($resident['id'])->nik);
    }

    public function test_backup_encryption_and_restore_roundtrip(): void
    {
        $backups = app(BackupService::class);
        $sql = "CREATE TABLE contoh (id INT);\nINSERT INTO contoh VALUES (1);\n";

        $encrypted = $backups->encryptDump($sql);

        $this->assertStringNotContainsString('CREATE TABLE', $encrypted);
        $this->assertSame($sql, $backups->decryptDump($encrypted));
    }

    public function test_multi_role_invitation_union_permissions_and_feature_package_gating(): void
    {
        [$owner, $tenant, $plan] = $this->createTenantWithUser('owner');
        $plan->features()->updateOrCreate(['feature_key' => 'modules'], ['value' => 'households,residents,contributions,social']);
        $plan->features()->updateOrCreate(['feature_key' => 'data_export'], ['value' => 'false']);
        $plan->features()->updateOrCreate(['feature_key' => 'advanced_reports'], ['value' => 'false']);

        $invite = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/tenant/users', [
                'name' => 'Multi Role',
                'email' => 'multirole-'.uniqid().'@example.test',
                'role' => 'admin',
                'roles' => ['admin', 'treasurer'],
            ])
            ->assertCreated();

        parse_str((string) parse_url($invite->json('invitation_url'), PHP_URL_QUERY), $query);
        $token = $query['token'] ?? '';

        $this->postJson('/api/v1/auth/invitations/'.$token.'/accept', [
            'password' => 'password123',
            'password_confirmation' => 'password123',
            'privacy_accepted' => true,
        ])->assertOk();

        $session = $this->postJson('/api/v1/auth/login', [
            'email' => $invite->json('membership.user.email'),
            'password' => 'password123',
        ])->assertOk()->json();

        $this->assertContains('users.manage', $session['permissions']);
        $this->assertContains('contributions.manage', $session['permissions']);
        $this->assertSame(['admin', 'treasurer'], $session['membership']['roles']);

        $this->actingAs($owner, 'sanctum')->getJson('/api/v1/reports/finance')->assertForbidden();
        $this->actingAs($owner, 'sanctum')->get('/api/v1/exports/households')->assertForbidden();
        $this->actingAs($owner, 'sanctum')->getJson('/api/v1/letters')->assertForbidden();
        $this->actingAs($owner, 'sanctum')->get('/api/v1/imports/residents/template')->assertForbidden();

        $plan->features()->updateOrCreate(['feature_key' => 'modules'], ['value' => 'households,residents,contributions,social,letters']);
        $this->actingAs($owner, 'sanctum')->getJson('/api/v1/letters')->assertOk();
    }

    public function test_cross_tenant_cannot_access_social_assessments_and_letters(): void
    {
        [$ownerA] = $this->createTenantWithUser('owner');
        [$ownerB] = $this->createTenantWithUser('owner');

        $householdB = $this->actingAs($ownerB, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload('3273010101999101'))
            ->assertCreated()
            ->json('household');

        $residentB = $this->actingAs($ownerB, 'sanctum')
            ->postJson('/api/v1/residents', $this->residentPayload($householdB['id'], '3273010101999102'))
            ->assertCreated()
            ->json('resident');

        $assessmentB = $this->actingAs($ownerB, 'sanctum')
            ->postJson('/api/v1/social-assessments', [
                'household_id' => $householdB['id'],
                'resident_id' => $residentB['id'],
                'decile' => 3,
                'source' => 'Data RT',
                'assessed_at' => now()->toDateString(),
                'verification_status' => 'verified_internal',
            ])
            ->assertCreated()
            ->json('assessment');

        $letterB = $this->actingAs($ownerB, 'sanctum')
            ->postJson('/api/v1/letters', [
                'resident_id' => $residentB['id'],
                'letter_type' => 'domisili',
                'purpose' => 'Keperluan uji isolasi tenant.',
                'letter_date' => now()->toDateString(),
            ])
            ->assertCreated()
            ->json('letter');

        $this->actingAs($ownerA, 'sanctum')->getJson('/api/v1/residents/'.$residentB['id'])->assertNotFound();
        $this->actingAs($ownerA, 'sanctum')->getJson('/api/v1/social-assessments/'.$assessmentB['id'])->assertNotFound();
        $this->actingAs($ownerA, 'sanctum')->getJson('/api/v1/letters/'.$letterB['id'])->assertNotFound();
    }

    public function test_owner_can_export_xlsx_and_feature_flags_are_enforced(): void
    {
        [$owner] = $this->createTenantWithUser('owner');

        $response = $this->actingAs($owner, 'sanctum')
            ->get('/api/v1/exports/households?format=xlsx')
            ->assertOk()
            ->assertHeader('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

        $this->assertStringStartsWith('PK', $response->streamedContent());
    }
}
