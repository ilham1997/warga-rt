<?php

namespace Tests\Feature;

use App\Models\ContributionBill;
use App\Models\ContributionPayment;
use App\Models\ContributionType;
use App\Models\LetterRequest;
use App\Models\PkhRecord;
use App\Models\SocialAssessment;
use App\Models\TenantUser;
use App\Models\User;
use App\Services\BackupService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;
use ZipArchive;

class SecurityRetentionBackupTest extends TestCase
{
    use RefreshDatabase, TenantFixtures;

    public function test_cross_tenant_idor_is_blocked_for_households_payments_letters_and_users(): void
    {
        Storage::fake('local');

        [$ownerA] = $this->createTenantWithUser('owner');
        [$ownerB] = $this->createTenantWithUser('owner');

        $householdB = $this->actingAs($ownerB, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload('3273010101999301'))
            ->assertCreated()
            ->json('household');

        $residentB = $this->actingAs($ownerB, 'sanctum')
            ->postJson('/api/v1/residents', $this->residentPayload($householdB['id'], '3273010101999302'))
            ->assertCreated()
            ->json('resident');

        $letterB = $this->actingAs($ownerB, 'sanctum')
            ->postJson('/api/v1/letters', [
                'resident_id' => $residentB['id'],
                'letter_type' => 'domisili',
                'purpose' => 'Keperluan uji IDOR.',
                'letter_date' => now()->toDateString(),
            ])
            ->assertCreated()
            ->json('letter');

        $typeB = $this->actingAs($ownerB, 'sanctum')
            ->postJson('/api/v1/contribution-types', [
                'name' => 'Iuran B',
                'default_amount' => 25000,
                'billing_unit' => 'household',
                'frequency' => 'monthly',
                'due_day' => 10,
                'is_active' => true,
            ])
            ->assertCreated()
            ->json('contribution_type');

        $billB = $this->actingAs($ownerB, 'sanctum')
            ->postJson('/api/v1/bills', [
                'contribution_type_id' => $typeB['id'],
                'household_id' => $householdB['id'],
                'period' => '2026-12',
                'amount' => 25000,
                'adjustment' => 0,
                'due_date' => '2026-12-10',
            ])
            ->assertCreated()
            ->json('bill');

        $paymentB = $this->actingAs($ownerB, 'sanctum')
            ->postJson('/api/v1/bills/'.$billB['id'].'/payments', [
                'amount' => 25000,
                'method' => 'transfer',
            ])
            ->assertCreated()
            ->json('payment');

        $proofPath = 'payment-proofs/tenant-b-proof.pdf';
        Storage::disk('local')->put($proofPath, 'rahasia-tenant-b');
        DB::table('contribution_payments')->where('id', $paymentB['id'])->update(['proof_path' => $proofPath]);

        $membershipB = TenantUser::query()->where('user_id', $ownerB->id)->firstOrFail();

        $this->actingAs($ownerA, 'sanctum')->getJson('/api/v1/households/'.$householdB['id'])->assertNotFound();
        $this->actingAs($ownerA, 'sanctum')
            ->putJson('/api/v1/households/'.$householdB['id'], $this->householdPayload('3273010101999301'))
            ->assertNotFound();
        $this->actingAs($ownerA, 'sanctum')->deleteJson('/api/v1/households/'.$householdB['id'])->assertNotFound();
        $this->actingAs($ownerA, 'sanctum')->getJson('/api/v1/letters/'.$letterB['id'])->assertNotFound();
        $this->actingAs($ownerA, 'sanctum')->get('/api/v1/letters/'.$letterB['id'].'/pdf')->assertNotFound();
        $this->actingAs($ownerA, 'sanctum')->get('/api/v1/payments/'.$paymentB['id'].'/proof')->assertNotFound();
        $this->actingAs($ownerA, 'sanctum')->postJson('/api/v1/payments/'.$paymentB['id'].'/cancel')->assertNotFound();
        $this->actingAs($ownerA, 'sanctum')->getJson('/api/v1/tenant/users/'.$membershipB->id)->assertNotFound();
        $this->actingAs($ownerA, 'sanctum')
            ->putJson('/api/v1/tenant/users/'.$membershipB->id, ['name' => 'Diretas'])
            ->assertNotFound();

        $this->assertDatabaseHas('households', ['id' => $householdB['id'], 'tenant_id' => $ownerB->memberships()->first()->tenant_id]);
        $this->assertDatabaseHas('contribution_payments', ['id' => $paymentB['id'], 'status' => 'valid']);
        $this->assertDatabaseHas('users', ['id' => $ownerB->id, 'name' => $ownerB->name]);

        $this->actingAs($ownerB, 'sanctum')->get('/api/v1/payments/'.$paymentB['id'].'/proof')->assertOk();
    }

    public function test_privacy_prune_removes_old_letters_payment_proofs_and_social_records(): void
    {
        Storage::fake('local');

        [$owner, $tenant] = $this->createTenantWithUser('owner');

        $household = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload('3273010101999401'))
            ->assertCreated()
            ->json('household');

        $resident = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/residents', $this->residentPayload($household['id'], '3273010101999402'))
            ->assertCreated()
            ->json('resident');

        $oldDate = now()->subYears(6)->toDateString();

        $letter = LetterRequest::create([
            'tenant_id' => $tenant->id,
            'household_id' => $household['id'],
            'resident_id' => $resident['id'],
            'letter_number' => '001/OLD/RT',
            'letter_type' => 'domisili',
            'recipient' => 'Instansi Lama',
            'purpose' => 'Surat lama.',
            'letter_date' => $oldDate,
            'status' => 'generated',
            'created_by' => $owner->id,
        ]);

        $recentLetter = LetterRequest::create([
            'tenant_id' => $tenant->id,
            'household_id' => $household['id'],
            'resident_id' => $resident['id'],
            'letter_number' => '002/NEW/RT',
            'letter_type' => 'domisili',
            'recipient' => 'Instansi Baru',
            'purpose' => 'Surat baru.',
            'letter_date' => now()->toDateString(),
            'status' => 'generated',
            'created_by' => $owner->id,
        ]);

        $type = ContributionType::create([
            'tenant_id' => $tenant->id,
            'name' => 'Iuran Retensi',
            'default_amount' => 10000,
            'billing_unit' => 'household',
            'frequency' => 'monthly',
            'due_day' => 10,
            'is_active' => true,
        ]);

        $bill = ContributionBill::create([
            'tenant_id' => $tenant->id,
            'contribution_type_id' => $type->id,
            'household_id' => $household['id'],
            'period' => '2020-01',
            'amount' => 10000,
            'adjustment' => 0,
            'status' => 'paid',
            'due_date' => '2020-01-10',
        ]);

        $payment = ContributionPayment::create([
            'tenant_id' => $tenant->id,
            'bill_id' => $bill->id,
            'received_by' => $owner->id,
            'amount' => 10000,
            'paid_at' => now()->subYears(6),
            'method' => 'cash',
            'proof_path' => 'payment-proofs/old-proof.txt',
            'status' => 'valid',
        ]);
        Storage::disk('local')->put('payment-proofs/old-proof.txt', 'bukti lama');
        DB::table('contribution_payments')->where('id', $payment->id)->update(['created_at' => now()->subYears(6)]);

        $assessment = SocialAssessment::create([
            'tenant_id' => $tenant->id,
            'household_id' => $household['id'],
            'resident_id' => $resident['id'],
            'decile' => 4,
            'source' => 'Data RT Lama',
            'assessed_at' => $oldDate,
            'verification_status' => 'verified_internal',
            'recorded_by' => $owner->id,
        ]);

        $pkh = PkhRecord::create([
            'tenant_id' => $tenant->id,
            'household_id' => $household['id'],
            'resident_id' => $resident['id'],
            'participation_status' => 'registered',
            'source' => 'Data PKH Lama',
            'verified_at' => $oldDate,
            'verification_status' => 'verified_internal',
            'recorded_by' => $owner->id,
        ]);

        $this->artisan('privacy:prune')->assertSuccessful();

        $this->assertDatabaseMissing('letter_requests', ['id' => $letter->id]);
        $this->assertDatabaseHas('letter_requests', ['id' => $recentLetter->id]);
        $this->assertDatabaseHas('contribution_payments', ['id' => $payment->id, 'proof_path' => null]);
        Storage::disk('local')->assertMissing('payment-proofs/old-proof.txt');
        $this->assertDatabaseMissing('social_assessments', ['id' => $assessment->id]);
        $this->assertDatabaseMissing('pkh_records', ['id' => $pkh->id]);
    }

    public function test_backup_files_is_encrypted_and_can_be_restored(): void
    {
        $backups = app(BackupService::class);
        $relative = 'testing/backup-'.Str::lower(Str::random(8)).'.txt';
        $source = storage_path('app/'.$relative);
        File::ensureDirectoryExists(dirname($source));
        File::put($source, 'isi-rahasia-berkas');

        $backupDirectory = storage_path('app/testing-backups-'.Str::random(6));
        config([
            'backup.path' => $backupDirectory,
            'backup.files_paths' => ['testing'],
            'backup.offsite_disk' => null,
        ]);

        try {
            $this->artisan('backup:files')->assertSuccessful();

            $archive = collect(File::files($backupDirectory))
                ->filter(fn ($file) => str_starts_with($file->getFilename(), 'wargart-files-'))
                ->sortByDesc(fn ($file) => $file->getMTime())
                ->first();

            $this->assertNotNull($archive);
            $raw = File::get($archive->getPathname());
            $this->assertStringNotContainsString('isi-rahasia-berkas', $raw);
            $this->assertStringNotContainsString('testing/', $raw);

            $zipBytes = $backups->decryptDump($raw);
            $tempZip = tempnam(sys_get_temp_dir(), 'wargart-test-');
            File::put($tempZip, $zipBytes);
            $zip = new ZipArchive;
            $this->assertTrue($zip->open($tempZip));
            $this->assertNotFalse($zip->locateName('storage/app/'.$relative));
            $zip->close();
            @unlink($tempZip);

            File::delete($source);
            $this->assertFileDoesNotExist($source);

            $this->artisan('backup:restore-files', ['file' => $archive->getPathname(), '--force' => true])->assertSuccessful();

            $this->assertFileExists($source);
            $this->assertSame('isi-rahasia-berkas', File::get($source));
        } finally {
            File::delete($source);
            File::deleteDirectory($backupDirectory);
        }
    }

    public function test_support_platform_role_can_read_but_cannot_mutate_and_platform_requires_mfa(): void
    {
        $withoutMfa = User::create([
            'name' => 'Platform Tanpa MFA',
            'email' => 'platform-nomfa-'.uniqid().'@example.test',
            'password' => 'password',
            'is_platform_admin' => true,
            'platform_role' => 'superadmin',
            'platform_active' => true,
        ]);

        $this->actingAs($withoutMfa, 'sanctum')->getJson('/api/v1/platform/plans')->assertForbidden();

        $support = User::create([
            'name' => 'Platform Support',
            'email' => 'platform-support-'.uniqid().'@example.test',
            'password' => 'password',
            'is_platform_admin' => true,
            'platform_role' => 'support',
            'platform_active' => true,
        ]);
        $support->forceFill(['two_factor_secret' => 'TESTSECRET', 'two_factor_confirmed_at' => now()])->save();

        $this->actingAs($support, 'sanctum')->getJson('/api/v1/platform/dashboard')->assertOk();
        $this->actingAs($support, 'sanctum')->getJson('/api/v1/platform/plans')->assertOk();
        $this->actingAs($support, 'sanctum')->getJson('/api/v1/platform/tenants')->assertOk();
        $this->actingAs($support, 'sanctum')->getJson('/api/v1/platform/settings')->assertOk();

        $this->actingAs($support, 'sanctum')->postJson('/api/v1/platform/plans', [
            'name' => 'Tidak Boleh',
            'code' => 'tidak-boleh',
        ])->assertForbidden();
        $this->actingAs($support, 'sanctum')->postJson('/api/v1/platform/settings', [])->assertForbidden();
        $this->assertDatabaseMissing('plans', ['code' => 'tidak-boleh']);
    }

    public function test_feature_package_blocks_all_modules_exports_and_advanced_reports(): void
    {
        [$owner, , $plan] = $this->createTenantWithUser('owner');
        $plan->features()->updateOrCreate(['feature_key' => 'modules'], ['value' => 'households']);
        $plan->features()->updateOrCreate(['feature_key' => 'data_export'], ['value' => 'false']);
        $plan->features()->updateOrCreate(['feature_key' => 'advanced_reports'], ['value' => 'false']);

        $this->actingAs($owner, 'sanctum')->getJson('/api/v1/households')->assertOk();
        $this->actingAs($owner, 'sanctum')->getJson('/api/v1/residents')->assertForbidden();
        $this->actingAs($owner, 'sanctum')->getJson('/api/v1/contribution-types')->assertForbidden();
        $this->actingAs($owner, 'sanctum')->getJson('/api/v1/social-assessments')->assertForbidden();
        $this->actingAs($owner, 'sanctum')->getJson('/api/v1/letters')->assertForbidden();
        $this->actingAs($owner, 'sanctum')->getJson('/api/v1/letter-templates')->assertForbidden();
        $this->actingAs($owner, 'sanctum')->getJson('/api/v1/letter-applications')->assertForbidden();
        $this->actingAs($owner, 'sanctum')->getJson('/api/v1/citizen-submissions')->assertForbidden();
        $this->actingAs($owner, 'sanctum')->get('/api/v1/imports/residents/template')->assertForbidden();
        $this->actingAs($owner, 'sanctum')->get('/api/v1/exports/residents')->assertForbidden();
        $this->actingAs($owner, 'sanctum')->getJson('/api/v1/reports/finance')->assertForbidden();
        $this->actingAs($owner, 'sanctum')->getJson('/api/v1/reports/social')->assertForbidden();

        $plan->features()->updateOrCreate(['feature_key' => 'modules'], [
            'value' => 'households,residents,contributions,social,reports,imports,exports,letters,templates,portal',
        ]);
        $plan->features()->updateOrCreate(['feature_key' => 'data_export'], ['value' => 'true']);
        $plan->features()->updateOrCreate(['feature_key' => 'advanced_reports'], ['value' => 'true']);

        $this->actingAs($owner, 'sanctum')->getJson('/api/v1/residents')->assertOk();
        $this->actingAs($owner, 'sanctum')->getJson('/api/v1/letter-templates')->assertOk();
        $this->actingAs($owner, 'sanctum')->getJson('/api/v1/citizen-submissions')->assertOk();
        $this->actingAs($owner, 'sanctum')->get('/api/v1/imports/residents/template')->assertOk();
        $this->actingAs($owner, 'sanctum')->getJson('/api/v1/reports/finance')->assertOk();
    }
}
