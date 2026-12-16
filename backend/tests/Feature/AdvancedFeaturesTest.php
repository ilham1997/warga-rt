<?php

namespace Tests\Feature;

use App\Models\LetterRequest;
use App\Models\SocialAssessment;
use App\Models\TenantUser;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class AdvancedFeaturesTest extends TestCase
{
    use RefreshDatabase, TenantFixtures;

    public function test_template_letter_generation_qr_verification_and_coordinates(): void
    {
        [$owner, $tenant] = $this->createTenantWithUser('owner');

        $household = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/households', [
                ...$this->householdPayload('3273010101998101'),
                'latitude' => -6.5950380,
                'longitude' => 106.8166350,
            ])
            ->assertCreated()
            ->assertJsonPath('household.latitude', -6.595038)
            ->json('household');

        $resident = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/residents', $this->residentPayload($household['id'], '3273010101998102'))
            ->assertCreated()
            ->json('resident');

        $template = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/letter-templates', [
                'name' => 'Domisili Standar',
                'category' => 'domisili',
                'content' => '<h2>Surat untuk {{nama}}</h2><p>NIK: {{nik}}</p><p>{{keperluan}}</p>{{qrcode}}',
                'is_active' => true,
            ])
            ->assertCreated()
            ->json('template');

        $letter = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/letters', [
                'resident_id' => $resident['id'],
                'letter_type' => 'domisili',
                'letter_template_id' => $template['id'],
                'purpose' => 'Pengurusan administrasi.',
                'letter_date' => now()->toDateString(),
            ])
            ->assertCreated()
            ->assertJsonPath('letter.template.id', $template['id'])
            ->json('letter');

        $stored = LetterRequest::query()->findOrFail($letter['id']);
        $this->assertStringContainsString('Warga Uji', (string) $stored->rendered_html);
        $this->assertNotNull($stored->verification_token);

        $this->getJson('/api/v1/letters/verify/'.$stored->verification_token)
            ->assertOk()
            ->assertJsonPath('valid', true)
            ->assertJsonPath('letter.signed_by', $owner->name);

        $this->actingAs($owner, 'sanctum')
            ->get('/api/v1/letters/'.$letter['id'].'/pdf')
            ->assertOk()
            ->assertHeader('content-type', 'application/pdf');

        $this->actingAs($owner, 'sanctum')
            ->get('/api/v1/letters/'.$letter['id'].'/docx')
            ->assertOk();

        $this->actingAs($owner, 'sanctum')
            ->getJson('/api/v1/map/points')
            ->assertOk()
            ->assertJsonPath('households.0.latitude', -6.595038);

        $this->actingAs($owner, 'sanctum')
            ->patchJson('/api/v1/households/'.$household['id'].'/coordinates', [
                'latitude' => -6.6001234,
                'longitude' => 106.8201234,
            ])
            ->assertOk()
            ->assertJsonPath('household.latitude', -6.6001234);

        $this->actingAs($owner, 'sanctum')
            ->patchJson('/api/v1/tenant/profile/coordinates', [
                'latitude' => -6.5951111,
                'longitude' => 106.8162222,
            ])
            ->assertOk()
            ->assertJsonPath('tenant.latitude', -6.5951111);

        $admin = User::create([
            'name' => 'Admin Koordinat',
            'email' => 'admin-koordinat-'.uniqid().'@example.test',
            'password' => 'password',
        ]);
        TenantUser::create([
            'tenant_id' => $tenant->id,
            'user_id' => $admin->id,
            'role' => 'admin',
            'status' => 'active',
            'social_access' => false,
            'joined_at' => now(),
        ]);

        $this->actingAs($admin, 'sanctum')
            ->patchJson('/api/v1/households/'.$household['id'].'/coordinates', [
                'latitude' => -6.6,
                'longitude' => 106.8,
            ])
            ->assertForbidden();

        $this->actingAs($admin, 'sanctum')
            ->patchJson('/api/v1/tenant/profile/coordinates', [
                'latitude' => -6.6,
                'longitude' => 106.8,
            ])
            ->assertForbidden();
    }

    public function test_desil_and_pkh_imports_and_payment_proof(): void
    {
        Storage::fake('local');
        [$owner] = $this->createTenantWithUser('owner');

        $household = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload('3273010101998201'))
            ->assertCreated()
            ->json('household');

        $resident = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/residents', $this->residentPayload($household['id'], '3273010101998202'))
            ->assertCreated()
            ->json('resident');

        $desilCsv = "nomor_kk,nik,nama_warga,decile,source,assessed_at,verification_status,notes\n"
            .'3273010101998201,3273010101998202,Warga Uji,3,Data RT,'.now()->toDateString().",verified_internal,\n";
        $desilFile = UploadedFile::fake()->createWithContent('desil.csv', $desilCsv);

        $this->actingAs($owner, 'sanctum')
            ->post('/api/v1/imports/desil/preview', ['file' => $desilFile])
            ->assertOk()
            ->assertJsonPath('summary.valid', 1);

        $this->actingAs($owner, 'sanctum')
            ->post('/api/v1/imports/desil/commit', ['file' => UploadedFile::fake()->createWithContent('desil.csv', $desilCsv)])
            ->assertOk()
            ->assertJsonPath('imported', 1);

        $this->assertSame(1, SocialAssessment::query()->where('resident_id', $resident['id'])->count());

        $pkhCsv = "nomor_kk,nik,nama_warga,participation_status,reference_number,start_date,end_date,source,verified_at,verification_status,notes\n"
            .'3273010101998201,3273010101998202,Warga Uji,registered,PKH-1,,,Data RT,'.now()->toDateString().",verified_internal,\n";
        $this->actingAs($owner, 'sanctum')
            ->post('/api/v1/imports/pkh/preview', ['file' => UploadedFile::fake()->createWithContent('pkh.csv', $pkhCsv)])
            ->assertOk()
            ->assertJsonPath('summary.valid', 1);

        $this->actingAs($owner, 'sanctum')
            ->post('/api/v1/imports/pkh/commit', ['file' => UploadedFile::fake()->createWithContent('pkh.csv', $pkhCsv)])
            ->assertOk()
            ->assertJsonPath('imported', 1);

        $type = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/contribution-types', [
                'name' => 'Iuran Bukti',
                'default_amount' => 10000,
                'billing_unit' => 'household',
                'frequency' => 'monthly',
                'is_active' => true,
            ])
            ->assertCreated()
            ->json('contribution_type');

        $bill = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/bills', [
                'contribution_type_id' => $type['id'],
                'household_id' => $household['id'],
                'period' => now()->format('Y-m'),
                'amount' => 10000,
                'due_date' => now()->addWeek()->toDateString(),
            ])
            ->assertCreated()
            ->json('bill');

        $paymentResponse = $this->actingAs($owner, 'sanctum')
            ->post('/api/v1/bills/'.$bill['id'].'/payments', [
                'amount' => 10000,
                'method' => 'transfer',
                'proof' => UploadedFile::fake()->image('bukti.jpg'),
            ], ['Accept' => 'application/json'])
            ->assertCreated();

        $this->assertStringContainsString('/payments/'.$paymentResponse->json('payment.id').'/proof', (string) $paymentResponse->json('payment.proof_url'));

        $this->actingAs($owner, 'sanctum')
            ->get('/api/v1'.$paymentResponse->json('payment.proof_url'))
            ->assertOk();
    }

    public function test_resident_portal_account_submission_and_letter_approval(): void
    {
        [$owner, $tenant, $plan] = $this->createTenantWithUser('owner');
        $plan->features()->create(['feature_key' => 'resident_portal', 'value' => 'true']);

        $household = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload('3273010101998301'))
            ->assertCreated()
            ->json('household');

        $resident = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/residents', $this->residentPayload($household['id'], '3273010101998302'))
            ->assertCreated()
            ->json('resident');

        $account = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/residents/'.$resident['id'].'/account', [
                'email' => 'warga-portal@example.test',
            ])
            ->assertCreated()
            ->assertJsonStructure(['membership', 'invitation_url', 'expires_at', 'message'])
            ->assertJsonMissingPath('temporary_password')
            ->json();

        $this->assertDatabaseHas('tenant_users', ['resident_id' => $resident['id'], 'status' => 'inactive']);

        parse_str((string) parse_url($account['invitation_url'], PHP_URL_QUERY), $query);
        $token = $query['token'] ?? '';
        $this->assertNotEmpty($token);

        $this->postJson('/api/v1/auth/invitations/'.$token.'/accept', [
            'password' => 'password123',
            'password_confirmation' => 'password123',
            'privacy_accepted' => true,
        ])->assertOk();

        $residentUser = User::query()->where('email', 'warga-portal@example.test')->firstOrFail();

        $this->postJson('/api/v1/auth/login', [
            'email' => 'warga-portal@example.test',
            'password' => 'password123',
        ])->assertOk()->assertJsonPath('membership.resident_id', $resident['id']);

        $this->actingAs($residentUser, 'sanctum')
            ->getJson('/api/v1/portal/overview')
            ->assertOk()
            ->assertJsonPath('resident.id', $resident['id'])
            ->assertJsonStructure([
                'applications' => ['data'],
                'submissions' => ['data'],
                'templates' => ['data'],
            ]);

        $this->actingAs($residentUser, 'sanctum')
            ->postJson('/api/v1/portal/submissions', [
                'type' => 'panic',
                'message' => 'Ada keadaan darurat di rumah.',
            ])
            ->assertCreated()
            ->assertJsonPath('submission.priority', 'urgent');

        $application = $this->actingAs($residentUser, 'sanctum')
            ->postJson('/api/v1/portal/applications', [
                'letter_type' => 'domisili',
                'purpose' => 'Mengajukan surat domisili.',
            ])
            ->assertCreated()
            ->json('application');

        $this->actingAs($owner, 'sanctum')
            ->getJson('/api/v1/letter-applications')
            ->assertOk()
            ->assertJsonPath('data.0.id', $application['id']);

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/letter-applications/'.$application['id'].'/approve', [])
            ->assertOk()
            ->assertJsonPath('application.status', 'approved');

        $this->assertDatabaseHas('letter_requests', [
            'tenant_id' => $tenant->id,
            'resident_id' => $resident['id'],
        ]);

        $this->assertDatabaseHas('audit_logs', ['action' => 'resident_account.invited']);
    }
}
