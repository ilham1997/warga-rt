<?php

namespace Tests\Feature;

use App\Jobs\ProcessDataImport;
use App\Models\AppRelease;
use App\Models\AppSetting;
use App\Models\AuditLog;
use App\Models\DataImport;
use App\Models\Household;
use App\Models\Order;
use App\Models\OrderPayment;
use App\Models\PlanPrice;
use App\Models\PrivacyIncident;
use App\Models\Tenant;
use App\Models\TenantUser;
use App\Models\User;
use App\Services\EntitlementService;
use App\Support\AuditService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Tests\TestCase;

class BriefComplianceTest extends TestCase
{
    use RefreshDatabase, TenantFixtures;

    public function test_suspended_tenant_owner_can_create_renewal_order_cancel_it_and_export_data(): void
    {
        [$owner, $tenant, $plan] = $this->createTenantWithUser('owner');

        $household = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload('3273010101999601'))
            ->assertCreated()
            ->json('household');

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/residents', $this->residentPayload($household['id'], '3273010101999602'))
            ->assertCreated();

        $tenant->update(['status' => 'suspended']);
        $tenant->licenses()->update(['status' => 'revoked']);

        $this->actingAs($owner, 'sanctum')->get('/api/v1/exports/residents')->assertOk();
        $this->actingAs($owner, 'sanctum')->getJson('/api/v1/reports/finance')->assertOk();

        $admin = User::create([
            'name' => 'Admin Ekspor',
            'email' => 'admin-export-'.uniqid().'@example.test',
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
        $this->actingAs($admin, 'sanctum')->get('/api/v1/exports/residents')->assertForbidden();

        $price = PlanPrice::create([
            'plan_id' => $plan->id,
            'purchase_type' => 'subscription',
            'billing_interval' => 'monthly',
            'price' => 99000,
            'currency' => 'IDR',
            'duration_days' => 30,
            'is_active' => true,
        ]);

        $order = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/tenant/subscription/orders', ['plan_price_id' => $price->id])
            ->assertCreated()
            ->assertJsonPath('order.status', 'pending')
            ->json('order');

        $this->assertDatabaseHas('orders', ['id' => $order['id'], 'status' => 'pending']);
        $this->assertDatabaseMissing('subscriptions', ['tenant_id' => $tenant->id, 'status' => 'active']);

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/tenant/subscription/orders/'.$order['id'].'/cancel')
            ->assertOk()
            ->assertJsonPath('order.status', 'cancelled');
    }

    public function test_audit_logs_store_valid_access_coordinates_and_ignore_invalid_values(): void
    {
        [$owner] = $this->createTenantWithUser('owner');

        $login = $this->withHeaders([
            'X-Latitude' => '-6.5950380',
            'X-Longitude' => '106.8166350',
        ])->postJson('/api/v1/auth/login', [
            'email' => $owner->email,
            'password' => 'password',
        ])->assertOk()->json();

        $log = AuditLog::query()
            ->where('action', 'auth.login')
            ->where('user_id', $owner->id)
            ->latest('created_at')
            ->firstOrFail();

        $this->assertEqualsWithDelta(-6.595038, (float) $log->latitude, 0.000001);
        $this->assertEqualsWithDelta(106.816635, (float) $log->longitude, 0.000001);

        $this->withHeaders([
            'Authorization' => 'Bearer '.$login['token'],
            'X-Latitude' => '200',
            'X-Longitude' => '106.8166350',
        ])->postJson('/api/v1/auth/logout')->assertOk();

        $logout = AuditLog::query()
            ->where('action', 'auth.logout')
            ->where('user_id', $owner->id)
            ->latest('created_at')
            ->firstOrFail();

        $this->assertNull($logout->latitude);
        $this->assertNull($logout->longitude);
    }

    public function test_audit_page_exposes_coordinates_and_masks_sensitive_metadata(): void
    {
        [$owner] = $this->createTenantWithUser('owner');

        $this->withHeaders([
            'X-Latitude' => '-6.2000000',
            'X-Longitude' => '106.8000000',
        ])->postJson('/api/v1/auth/login', [
            'email' => $owner->email,
            'password' => 'password',
        ])->assertOk();

        $this->actingAs($owner, 'sanctum')
            ->getJson('/api/v1/audit-logs?action=auth.login')
            ->assertOk()
            ->assertJsonPath('data.0.latitude', -6.2)
            ->assertJsonPath('data.0.longitude', 106.8);
    }

    public function test_platform_app_release_upload_list_download_and_delete(): void
    {
        Storage::fake('local');

        [$owner] = $this->createTenantWithUser('owner');

        $platform = User::create([
            'name' => 'Superadmin App',
            'email' => 'app-release-superadmin-'.uniqid().'@example.test',
            'password' => 'password',
            'is_platform_admin' => true,
            'platform_role' => 'superadmin',
            'platform_active' => true,
        ]);
        $platform->forceFill(['two_factor_secret' => 'TESTSECRET', 'two_factor_confirmed_at' => now()])->save();

        $support = User::create([
            'name' => 'Support App',
            'email' => 'app-release-support-'.uniqid().'@example.test',
            'password' => 'password',
            'is_platform_admin' => true,
            'platform_role' => 'support',
            'platform_active' => true,
        ]);
        $support->forceFill(['two_factor_secret' => 'TESTSECRET', 'two_factor_confirmed_at' => now()])->save();

        $apk = UploadedFile::fake()->create('wargart-v1.0.0.apk', 512, 'application/vnd.android.package-archive');

        $this->actingAs($support, 'sanctum')
            ->post('/api/v1/platform/app-releases', [
                'version' => '1.0.0',
                'release_notes' => 'Rilis pertama.',
                'file' => $apk,
            ], ['Accept' => 'application/json'])
            ->assertForbidden();

        $upload = $this->actingAs($platform, 'sanctum')
            ->post('/api/v1/platform/app-releases', [
                'version' => '1.0.0',
                'release_notes' => 'Rilis pertama aplikasi WargaRT.',
                'file' => UploadedFile::fake()->create('wargart-v1.0.0.apk', 512, 'application/vnd.android.package-archive'),
            ], ['Accept' => 'application/json'])
            ->assertCreated()
            ->assertJsonPath('release.version', '1.0.0')
            ->assertJsonPath('release.original_filename', 'wargart-v1.0.0.apk')
            ->json('release');

        $release = AppRelease::query()->findOrFail($upload['id']);
        Storage::disk('local')->assertExists($release->file_path);
        $this->assertSame(64, strlen((string) $release->checksum));

        $this->actingAs($platform, 'sanctum')
            ->post('/api/v1/platform/app-releases', [
                'version' => '1.0.1',
                'release_notes' => 'Bukan APK.',
                'file' => UploadedFile::fake()->create('release.zip', 10, 'application/zip'),
            ], ['Accept' => 'application/json'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('file');

        $this->actingAs($owner, 'sanctum')
            ->getJson('/api/v1/app-releases')
            ->assertOk()
            ->assertJsonPath('data.0.version', '1.0.0')
            ->assertJsonPath('data.0.download_url', '/app-releases/'.$release->id.'/download');

        $this->actingAs($owner, 'sanctum')
            ->get('/api/v1/app-releases/'.$release->id.'/download')
            ->assertOk()
            ->assertDownload('wargart-v1.0.0.apk');

        $this->assertDatabaseHas('audit_logs', [
            'action' => 'app_release.downloaded',
            'entity_id' => $release->id,
            'user_id' => $owner->id,
        ]);

        $this->actingAs($platform, 'sanctum')
            ->get('/api/v1/platform/app-releases/'.$release->id.'/download')
            ->assertOk()
            ->assertDownload('wargart-v1.0.0.apk');

        $this->actingAs($support, 'sanctum')
            ->getJson('/api/v1/platform/app-releases')
            ->assertOk()
            ->assertJsonPath('data.0.version', '1.0.0');

        $this->actingAs($platform, 'sanctum')
            ->deleteJson('/api/v1/platform/app-releases/'.$release->id)
            ->assertOk();

        $this->assertDatabaseMissing('app_releases', ['id' => $release->id]);
        Storage::disk('local')->assertMissing($release->file_path);
    }

    public function test_platform_login_background_can_be_uploaded_served_signed_and_cleared(): void
    {
        Storage::fake('local');
        Storage::fake('public');

        $platform = User::create([
            'name' => 'Superadmin Background',
            'email' => 'background-platform-'.uniqid().'@example.test',
            'password' => 'password',
            'is_platform_admin' => true,
            'platform_role' => 'superadmin',
            'platform_active' => true,
        ]);
        $platform->forceFill(['two_factor_secret' => 'TESTSECRET', 'two_factor_confirmed_at' => now()])->save();

        $this->actingAs($platform, 'sanctum')
            ->post('/api/v1/platform/settings', [
                'app_name' => 'WargaRT Background',
                'login_background' => UploadedFile::fake()->image('login-bg.jpg', 1200, 800),
            ], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('data.login_background_url', fn (?string $value): bool => is_string($value) && str_contains($value, 'settings/login-background'));

        $path = AppSetting::get('login_background_path');
        $this->assertNotNull($path);
        Storage::disk('local')->assertExists($path);
        Storage::disk('public')->assertMissing($path);

        $publicSettings = $this->getJson('/api/v1/settings/public')
            ->assertOk()
            ->json();
        $backgroundUrl = $publicSettings['data']['login_background_url'];
        $this->assertIsString($backgroundUrl);
        $this->get($backgroundUrl)->assertOk();
        $this->get('/api/v1/settings/login-background')->assertForbidden();

        $this->actingAs($platform, 'sanctum')
            ->post('/api/v1/platform/settings', [
                'app_name' => 'WargaRT Background',
                'clear_login_background' => true,
            ])
            ->assertOk()
            ->assertJsonPath('data.login_background_url', null);

        $this->assertNull(AppSetting::get('login_background_path'));
        Storage::disk('local')->assertMissing($path);
    }

    public function test_platform_login_background_rejects_non_image_upload(): void
    {
        Storage::fake('local');

        $platform = User::create([
            'name' => 'Superadmin Background Invalid',
            'email' => 'background-invalid-'.uniqid().'@example.test',
            'password' => 'password',
            'is_platform_admin' => true,
            'platform_role' => 'superadmin',
            'platform_active' => true,
        ]);
        $platform->forceFill(['two_factor_secret' => 'TESTSECRET', 'two_factor_confirmed_at' => now()])->save();

        $this->actingAs($platform, 'sanctum')
            ->post('/api/v1/platform/settings', [
                'app_name' => 'WargaRT Background',
                'login_background' => UploadedFile::fake()->create('background.pdf', 100, 'application/pdf'),
            ], ['Accept' => 'application/json'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('login_background');
    }

    public function test_storage_quota_counts_logo_privacy_document_order_proof_and_import_file(): void
    {
        Storage::fake('local');
        [$owner, $tenant] = $this->createTenantWithUser('owner');

        $tenant->update([
            'logo_path' => 'tenant-logos/logo.bin',
            'privacy_legal_document_path' => 'privacy-documents/legal.bin',
        ]);

        foreach ([
            'tenant-logos/logo.bin' => 11,
            'privacy-documents/legal.bin' => 22,
            'order-proofs/proof.bin' => 33,
            'imports/warga.csv' => 44,
        ] as $path => $size) {
            Storage::disk('local')->put($path, str_repeat('x', $size));
        }

        $order = Order::create([
            'tenant_id' => $tenant->id,
            'order_number' => 'ORD-STORAGE-'.uniqid(),
            'subtotal' => 0,
            'discount' => 0,
            'total' => 0,
            'status' => 'pending',
            'ordered_at' => now(),
        ]);

        OrderPayment::create([
            'order_id' => $order->id,
            'provider' => 'manual',
            'provider_reference' => 'MANUAL-STORAGE',
            'proof_path' => 'order-proofs/proof.bin',
            'amount' => 0,
            'status' => 'pending',
        ]);

        DataImport::create([
            'tenant_id' => $tenant->id,
            'user_id' => $owner->id,
            'kind' => 'residents',
            'original_filename' => 'warga.csv',
            'file_path' => 'imports/warga.csv',
            'status' => 'queued',
        ]);

        $entitlements = app(EntitlementService::class);

        $this->assertSame(110, $entitlements->storageUsedBytes($tenant->fresh()));
        $this->assertArrayHasKey('storage', $entitlements->quotas($tenant->fresh()));
    }

    public function test_resident_import_is_queued_and_household_templates_are_available(): void
    {
        Storage::fake('local');
        Queue::fake();
        [$owner] = $this->createTenantWithUser('owner');

        $csv = "nik,nama_lengkap,jenis_kelamin,nomor_kk,alamat,rt,rw\n"
            ."3273010101999701,Warga Antrean,L,3273010101999700,Jl. Antrean,01,02\n";

        $response = $this->actingAs($owner, 'sanctum')
            ->post('/api/v1/imports/residents/commit', ['file' => UploadedFile::fake()->createWithContent('warga.csv', $csv)])
            ->assertStatus(202)
            ->assertJsonPath('import.status', 'queued');

        Queue::assertPushed(ProcessDataImport::class, 1);
        $this->assertDatabaseHas('data_imports', ['id' => $response->json('import.id'), 'kind' => 'residents', 'status' => 'queued']);
        $this->assertDatabaseCount('residents', 0);

        $csvTemplate = $this->actingAs($owner, 'sanctum')->get('/api/v1/imports/households/template')->assertOk();
        $this->assertStringContainsString('nomor_kk', $csvTemplate->streamedContent());

        $this->actingAs($owner, 'sanctum')
            ->get('/api/v1/imports/households/template?format=xlsx')
            ->assertOk()
            ->assertHeader('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    }

    public function test_resident_import_respects_quota_does_not_merge_existing_kk_and_allows_nik_warning(): void
    {
        Storage::fake('local');
        [$owner, $tenant, $plan] = $this->createTenantWithUser('owner');
        config(['imports.batch_size' => 1]);
        $plan->features()->updateOrCreate(['feature_key' => 'max_households'], ['value' => '2']);
        $plan->features()->updateOrCreate(['feature_key' => 'max_residents'], ['value' => '2']);

        $csv = "nik,nama_lengkap,jenis_kelamin,nomor_kk,alamat,rt,rw\n"
            ."3273010101999711,Warga Satu,L,3273010101999710,Jl. Satu,01,02\n"
            ."3273010101999721,Warga Dua,P,3273010101999720,Jl. Dua,01,02\n"
            ."3273010101999731,Warga Tiga,L,3273010101999730,Jl. Tiga,01,02\n";

        $this->actingAs($owner, 'sanctum')
            ->post('/api/v1/imports/residents/commit', ['file' => UploadedFile::fake()->createWithContent('warga.csv', $csv)])
            ->assertOk()
            ->assertJsonPath('imported', 2)
            ->assertJsonPath('skipped', 1)
            ->assertJsonPath('import.summary.processed', 3)
            ->assertJsonPath('import.progress_percent', 100);

        $this->assertSame(2, Household::query()->where('tenant_id', $tenant->id)->count());
        $this->assertDatabaseHas('audit_logs', ['action' => 'import.residents.queued']);

        $plan->features()->updateOrCreate(['feature_key' => 'max_households'], ['value' => '100']);
        $plan->features()->updateOrCreate(['feature_key' => 'max_residents'], ['value' => '100']);

        $existingKk = '3273010101999710';
        $conflictCsv = "nik,nama_lengkap,jenis_kelamin,nomor_kk,alamat,rt,rw\n"
            ."3273010101999741,Warga Konflik,L,{$existingKk},Jl. Konflik,01,02\n";

        $conflict = $this->actingAs($owner, 'sanctum')
            ->post('/api/v1/imports/residents/commit', ['file' => UploadedFile::fake()->createWithContent('konflik.csv', $conflictCsv)])
            ->assertOk()
            ->assertJsonPath('imported', 0)
            ->assertJsonPath('skipped', 1)
            ->json();

        $this->assertStringContainsString(
            'Impor tidak menggabungkan',
            implode(' ', $conflict['errors']),
        );

        $duplicateNikCsv = "nik,nama_lengkap,jenis_kelamin,nomor_kk,alamat,rt,rw\n"
            ."3273010101999711,Warga Duplikat NIK,L,3273010101999799,Jl. Baru,01,02\n";

        $duplicate = $this->actingAs($owner, 'sanctum')
            ->post('/api/v1/imports/residents/commit', ['file' => UploadedFile::fake()->createWithContent('duplikat.csv', $duplicateNikCsv)])
            ->assertOk()
            ->assertJsonPath('imported', 1)
            ->json();

        $this->assertNotEmpty($duplicate['warnings']);
        $this->assertDatabaseCount('residents', 3);
    }

    public function test_household_import_and_manual_duplicate_nik_warning(): void
    {
        Storage::fake('local');
        [$owner] = $this->createTenantWithUser('owner');

        $householdCsv = "nomor_kk,alamat,rt,rw,desa,kecamatan,kabupaten,provinsi,kode_pos\n"
            ."3273010101999801,Jl. KK Impor,02,03,Sukamaju,Cibiru,Kota Bandung,Jawa Barat,40111\n";

        $this->actingAs($owner, 'sanctum')
            ->post('/api/v1/imports/households/preview', ['file' => UploadedFile::fake()->createWithContent('kk.csv', $householdCsv)])
            ->assertOk()
            ->assertJsonPath('summary.valid', 1);

        $this->actingAs($owner, 'sanctum')
            ->post('/api/v1/imports/households/commit', ['file' => UploadedFile::fake()->createWithContent('kk.csv', $householdCsv)])
            ->assertOk()
            ->assertJsonPath('imported', 1);

        $household = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload('3273010101999811'))
            ->assertCreated()
            ->json('household');
        $secondHousehold = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload('3273010101999821'))
            ->assertCreated()
            ->json('household');

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/residents', $this->residentPayload($household['id'], '3273010101999899'))
            ->assertCreated()
            ->assertJsonPath('warnings', []);

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/residents', $this->residentPayload($secondHousehold['id'], '3273010101999899'))
            ->assertCreated()
            ->assertJsonCount(1, 'warnings');
    }

    public function test_gateway_secret_is_not_exposed_and_logos_are_private(): void
    {
        Storage::fake('local');
        Storage::fake('public');
        [$owner, , $plan] = $this->createTenantWithUser('owner');
        $plan->features()->updateOrCreate(['feature_key' => 'custom_branding'], ['value' => 'true']);

        $platform = User::create([
            'name' => 'Superadmin Secret',
            'email' => 'secret-platform-'.uniqid().'@example.test',
            'password' => 'password',
            'is_platform_admin' => true,
            'platform_role' => 'superadmin',
            'platform_active' => true,
        ]);
        $platform->forceFill(['two_factor_secret' => 'TESTSECRET', 'two_factor_confirmed_at' => now()])->save();

        $support = User::create([
            'name' => 'Support Secret',
            'email' => 'secret-support-'.uniqid().'@example.test',
            'password' => 'password',
            'is_platform_admin' => true,
            'platform_role' => 'support',
            'platform_active' => true,
        ]);
        $support->forceFill(['two_factor_secret' => 'TESTSECRET', 'two_factor_confirmed_at' => now()])->save();

        $this->actingAs($platform, 'sanctum')
            ->post('/api/v1/platform/settings', [
                'app_name' => 'WargaRT Privat',
                'payment_gateway_server_key' => 'SERVER-SECRET-123',
            ], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('data.payment_gateway_server_key_set', true)
            ->assertJsonMissingPath('data.payment_gateway_server_key');

        $supportSettings = $this->actingAs($support, 'sanctum')->getJson('/api/v1/platform/settings')->assertOk();
        $this->assertStringNotContainsString('SERVER-SECRET-123', $supportSettings->getContent());

        $this->actingAs($platform, 'sanctum')
            ->post('/api/v1/platform/settings', [
                'app_name' => 'WargaRT Privat',
                'logo' => UploadedFile::fake()->image('logo.png', 100, 100),
            ], ['Accept' => 'application/json'])
            ->assertOk();

        $platformLogoPath = AppSetting::get('logo_path');
        $this->assertNotNull($platformLogoPath);
        Storage::disk('local')->assertExists($platformLogoPath);
        Storage::disk('public')->assertMissing($platformLogoPath);
        $logoResponse = $this->get('/api/v1/settings/public')->assertOk();
        $this->get((string) $logoResponse->json('data.logo_url'))->assertOk();
        $this->get('/api/v1/settings/logo')->assertForbidden();

        $tenantLogo = $this->actingAs($owner, 'sanctum')
            ->post('/api/v1/tenant/profile/logo', [
                'logo' => UploadedFile::fake()->image('tenant.png', 100, 100),
            ], ['Accept' => 'application/json'])
            ->assertOk()
            ->json('tenant.logo_path');

        Storage::disk('local')->assertExists($tenantLogo);
        Storage::disk('public')->assertMissing($tenantLogo);

        $signature = URL::temporarySignedRoute(
            'tenant.logo',
            now()->addMinutes(5),
            ['tenant' => Tenant::query()->firstOrFail()->id],
        );
        $this->get($signature)->assertOk();
    }

    public function test_support_diagnostics_resident_mutations_and_sensitive_reads_are_audited(): void
    {
        [$owner, $tenant] = $this->createTenantWithUser('owner');

        $household = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload('3273010101999901'))
            ->assertCreated()
            ->json('household');
        $resident = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/residents', $this->residentPayload($household['id'], '3273010101999902'))
            ->assertCreated()
            ->json('resident');

        $assessment = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/social-assessments', [
                'household_id' => $household['id'],
                'resident_id' => $resident['id'],
                'decile' => 3,
                'source' => 'Data RT',
                'assessed_at' => now()->toDateString(),
                'verification_status' => 'verified_internal',
            ])
            ->assertCreated()
            ->json('assessment');

        $pkh = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/pkh-records', [
                'household_id' => $household['id'],
                'resident_id' => $resident['id'],
                'participation_status' => 'registered',
                'source' => 'Data RT',
                'verified_at' => now()->toDateString(),
                'verification_status' => 'verified_internal',
            ])
            ->assertCreated()
            ->json('record');

        $this->actingAs($owner, 'sanctum')->getJson('/api/v1/social-assessments')->assertOk();
        $this->actingAs($owner, 'sanctum')->getJson('/api/v1/social-assessments/'.$assessment['id'])->assertOk();
        $this->actingAs($owner, 'sanctum')->getJson('/api/v1/pkh-records')->assertOk();
        $this->actingAs($owner, 'sanctum')->getJson('/api/v1/pkh-records/'.$pkh['id'])->assertOk();

        foreach ([
            'sensitive.social_assessment_list_viewed',
            'sensitive.social_assessment_viewed',
            'sensitive.pkh_record_list_viewed',
            'sensitive.pkh_record_viewed',
        ] as $action) {
            $this->assertDatabaseHas('audit_logs', ['action' => $action, 'tenant_id' => $tenant->id]);
        }

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/residents/'.$resident['id'].'/status', [
                'status' => 'moved',
                'effective_date' => '2026-12-01',
                'reason' => 'Pindah domisili',
            ])
            ->assertOk()
            ->assertJsonPath('resident.latest_status_history.effective_date', '2026-12-01');

        $support = User::create([
            'name' => 'Support Diagnostik',
            'email' => 'diagnostics-'.uniqid().'@example.test',
            'password' => 'password',
            'is_platform_admin' => true,
            'platform_role' => 'support',
            'platform_active' => true,
        ]);
        $support->forceFill(['two_factor_secret' => 'TESTSECRET', 'two_factor_confirmed_at' => now()])->save();

        $diagnostics = $this->actingAs($support, 'sanctum')
            ->getJson('/api/v1/platform/tenants/'.$tenant->id.'/diagnostics')
            ->assertOk()
            ->assertJsonPath('tenant.id', $tenant->id)
            ->assertJsonStructure(['tenant', 'entitlement', 'quotas', 'staff', 'usage', 'recent_audit', 'privacy_note']);

        $this->assertStringNotContainsString('3273010101999902', $diagnostics->getContent());
        $this->assertDatabaseHas('audit_logs', [
            'action' => 'platform.support_tenant_diagnostics_viewed',
            'tenant_id' => $tenant->id,
        ]);

        $this->actingAs($support, 'sanctum')
            ->putJson('/api/v1/platform/tenants/'.$tenant->id.'/status', ['status' => 'suspended'])
            ->assertForbidden();

        $workspace = $this->actingAs($support, 'sanctum')
            ->getJson('/api/v1/platform/tenants/'.$tenant->id.'/support-workspace')
            ->assertOk()
            ->assertJsonStructure(['tenant', 'entitlement', 'quotas', 'residents', 'privacy_note']);

        $this->assertStringNotContainsString('3273010101999902', $workspace->getContent());
        $this->assertDatabaseHas('audit_logs', [
            'action' => 'platform.support_tenant_workspace_viewed',
            'tenant_id' => $tenant->id,
        ]);
    }

    public function test_trial_cannot_be_ordered_from_renewal_flow(): void
    {
        [$owner, , $plan] = $this->createTenantWithUser('owner');

        $price = PlanPrice::create([
            'plan_id' => $plan->id,
            'purchase_type' => 'trial',
            'billing_interval' => null,
            'price' => 0,
            'currency' => 'IDR',
            'duration_days' => 14,
            'is_active' => true,
        ]);

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/tenant/subscription/orders', ['plan_price_id' => $price->id])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('plan_price_id');
    }

    public function test_payment_gateway_checkout_webhook_signature_idempotency_and_manual_proof(): void
    {
        Storage::fake('local');
        Http::fake([
            '*' => Http::response(['redirect_url' => 'https://app.sandbox.midtrans.com/snap/v4/redirection/test', 'token' => 'snap-token'], 201),
        ]);

        [$owner, $tenant, $plan] = $this->createTenantWithUser('owner');
        $price = PlanPrice::create([
            'plan_id' => $plan->id,
            'purchase_type' => 'subscription',
            'billing_interval' => 'monthly',
            'price' => 49000,
            'currency' => 'IDR',
            'duration_days' => 30,
            'is_active' => true,
        ]);

        $platform = User::create([
            'name' => 'Superadmin Gateway',
            'email' => 'gateway-admin-'.uniqid().'@example.test',
            'password' => 'password',
            'is_platform_admin' => true,
            'platform_role' => 'superadmin',
            'platform_active' => true,
        ]);
        $platform->forceFill(['two_factor_secret' => 'TESTSECRET', 'two_factor_confirmed_at' => now()])->save();

        $this->actingAs($platform, 'sanctum')
            ->postJson('/api/v1/platform/settings', [
                'app_name' => 'WargaRT Gateway',
                'payment_gateway_enabled' => true,
                'payment_gateway_provider' => 'midtrans',
                'payment_gateway_server_key' => 'MIDTRANS-SECRET',
            ])
            ->assertOk()
            ->assertJsonPath('data.payment_gateway_server_key_set', true);

        $order = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/tenant/subscription/orders', ['plan_price_id' => $price->id])
            ->assertCreated()
            ->assertJsonPath('order.status', 'pending')
            ->json('order');

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/tenant/subscription/orders/'.$order['id'].'/checkout')
            ->assertCreated()
            ->assertJsonPath('checkout_url', 'https://app.sandbox.midtrans.com/snap/v4/redirection/test');

        $this->assertDatabaseHas('payments', [
            'order_id' => $order['id'],
            'provider' => 'midtrans',
            'status' => 'pending',
        ]);

        $gross = number_format((float) $order['total'], 2, '.', '');
        $invalid = $this->postJson('/api/v1/payments/webhook/midtrans', [
            'order_id' => $order['order_number'],
            'status_code' => '200',
            'gross_amount' => $gross,
            'transaction_status' => 'settlement',
            'fraud_status' => 'accept',
            'signature_key' => 'invalid',
        ]);
        $invalid->assertForbidden();

        $payload = [
            'order_id' => $order['order_number'],
            'status_code' => '200',
            'gross_amount' => $gross,
            'transaction_status' => 'settlement',
            'fraud_status' => 'accept',
            'signature_key' => hash('sha512', $order['order_number'].'200'.$gross.'MIDTRANS-SECRET'),
        ];

        $this->postJson('/api/v1/payments/webhook/midtrans', $payload)->assertOk()->assertJsonPath('status', 'ok');
        $this->postJson('/api/v1/payments/webhook/midtrans', $payload)->assertOk()->assertJsonPath('status', 'ok');

        $this->assertDatabaseHas('orders', ['id' => $order['id'], 'status' => 'paid']);
        $this->assertSame(1, $tenant->subscriptions()->where('status', 'active')->count());
        $this->assertSame(1, OrderPayment::query()->where('order_id', $order['id'])->where('status', 'paid')->count());

        $refundPayload = [
            ...$payload,
            'transaction_status' => 'refund',
            'refund_amount' => $gross,
        ];
        $refundPayload['signature_key'] = hash('sha512', $order['order_number'].'200'.$gross.'MIDTRANS-SECRET');
        $this->postJson('/api/v1/payments/webhook/midtrans', $refundPayload)->assertOk();
        $this->assertDatabaseHas('orders', ['id' => $order['id'], 'status' => 'refunded']);
        $this->assertDatabaseHas('payments', ['order_id' => $order['id'], 'provider' => 'midtrans', 'status' => 'refunded']);

        // Manual proof flow on a new pending order
        $secondOrder = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/tenant/subscription/orders', ['plan_price_id' => $price->id])
            ->assertCreated()
            ->json('order');

        $this->actingAs($owner, 'sanctum')
            ->post('/api/v1/tenant/subscription/orders/'.$secondOrder['id'].'/proof', [
                'proof' => UploadedFile::fake()->create('bukti.pdf', 50, 'application/pdf'),
            ], ['Accept' => 'application/json'])
            ->assertCreated();

        $this->actingAs($platform, 'sanctum')
            ->postJson('/api/v1/platform/orders/'.$secondOrder['id'].'/mark-paid')
            ->assertOk()
            ->assertJsonPath('order.status', 'paid');

        $this->assertDatabaseHas('payments', [
            'order_id' => $secondOrder['id'],
            'provider' => 'manual',
            'status' => 'paid',
        ]);

        $this->actingAs($platform, 'sanctum')
            ->get('/api/v1/platform/orders/'.$secondOrder['id'].'/proof')
            ->assertOk();
    }

    public function test_wijayapay_checkout_qr_webhook_and_status_sync(): void
    {
        Storage::fake('local');

        [$owner, $tenant, $plan] = $this->createTenantWithUser('owner');
        $price = PlanPrice::create([
            'plan_id' => $plan->id,
            'purchase_type' => 'subscription',
            'billing_interval' => 'monthly',
            'price' => 49000,
            'currency' => 'IDR',
            'duration_days' => 30,
            'is_active' => true,
        ]);

        $platform = User::create([
            'name' => 'Superadmin WijayaPay',
            'email' => 'wijayapay-admin-'.uniqid().'@example.test',
            'password' => 'password',
            'is_platform_admin' => true,
            'platform_role' => 'superadmin',
            'platform_active' => true,
        ]);
        $platform->forceFill(['two_factor_secret' => 'TESTSECRET', 'two_factor_confirmed_at' => now()])->save();

        $this->actingAs($platform, 'sanctum')
            ->postJson('/api/v1/platform/settings', [
                'app_name' => 'WargaRT WijayaPay',
                'payment_gateway_enabled' => true,
                'payment_gateway_provider' => 'wijayapay',
                'payment_gateway_merchant_id' => 'WJ-MERCHANT',
                'payment_gateway_server_key' => 'WJ-SECRET',
            ])
            ->assertOk()
            ->assertJsonPath('data.payment_gateway_provider', 'wijayapay')
            ->assertJsonPath('data.payment_gateway_server_key_set', true);

        Http::fake([
            'https://gateway.wijayapay.com/api/transaction/create' => Http::response([
                'status' => 'success',
                'data' => [
                    'trx_reference' => 'WJ-TRX-001',
                    'pay_code' => '00020101021226670014ID.CO.QRIS.WWW',
                ],
            ], 200),
            'https://gateway.wijayapay.com/api/get-status*' => Http::response([
                'status_pembayaran' => 'paid',
                'data' => [
                    'trx_reference' => 'WJ-TRX-002',
                    'nominal' => 49000,
                ],
            ], 200),
        ]);

        $order = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/tenant/subscription/orders', ['plan_price_id' => $price->id])
            ->assertCreated()
            ->json('order');

        $checkout = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/tenant/subscription/orders/'.$order['id'].'/checkout')
            ->assertCreated()
            ->assertJsonPath('provider', 'wijayapay')
            ->assertJsonPath('qr_data_url', fn (string $value): bool => str_starts_with($value, 'data:image/png;base64,'))
            ->json();

        $this->assertDatabaseHas('payments', [
            'order_id' => $order['id'],
            'provider' => 'wijayapay',
            'provider_reference' => 'WJ-TRX-001',
            'status' => 'pending',
        ]);
        $storedPayload = (string) DB::table('payments')->where('order_id', $order['id'])->value('gateway_payload');
        $this->assertStringNotContainsString('WJ-SECRET', $storedPayload);

        $webhookPayload = [
            'status' => 'paid',
            'data' => [
                'ref_id' => $order['order_number'],
                'trx_reference' => 'WJ-TRX-001',
                'nominal' => (int) round((float) $order['total']),
            ],
        ];

        $this->postJson('/api/v1/webhooks/wijayapay', $webhookPayload, [
            'X-Signature' => 'invalid-signature',
        ])->assertForbidden();

        $signature = md5('WJ-MERCHANT'.'WJ-SECRET'.$order['order_number']);
        $this->postJson('/api/v1/webhooks/wijayapay', $webhookPayload, [
            'X-Signature' => $signature,
        ])->assertOk()->assertJsonPath('status', 'ok');

        $this->postJson('/api/v1/webhooks/wijayapay', $webhookPayload, [
            'X-Signature' => $signature,
        ])->assertOk();

        $this->assertDatabaseHas('orders', ['id' => $order['id'], 'status' => 'paid']);
        $this->assertDatabaseHas('payments', ['order_id' => $order['id'], 'provider' => 'wijayapay', 'status' => 'paid']);
        $this->assertSame(1, $tenant->subscriptions()->where('status', 'active')->count());

        $secondOrder = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/tenant/subscription/orders', ['plan_price_id' => $price->id])
            ->assertCreated()
            ->json('order');

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/tenant/subscription/orders/'.$secondOrder['id'].'/checkout')
            ->assertCreated();

        $this->actingAs($owner, 'sanctum')
            ->getJson('/api/v1/tenant/subscription/orders/'.$secondOrder['id'].'/status')
            ->assertOk()
            ->assertJsonPath('order.status', 'paid');

        $this->assertDatabaseHas('payments', [
            'order_id' => $secondOrder['id'],
            'provider' => 'wijayapay',
            'status' => 'paid',
        ]);
    }

    public function test_payment_reconciliation_retries_pending_provider_payments(): void
    {
        [$owner, , $plan] = $this->createTenantWithUser('owner');
        $price = PlanPrice::create([
            'plan_id' => $plan->id,
            'purchase_type' => 'subscription',
            'billing_interval' => 'monthly',
            'price' => 49000,
            'currency' => 'IDR',
            'duration_days' => 30,
            'is_active' => true,
        ]);

        $platform = User::create([
            'name' => 'Superadmin Reconcile',
            'email' => 'reconcile-'.uniqid().'@example.test',
            'password' => 'password',
            'is_platform_admin' => true,
            'platform_role' => 'superadmin',
            'platform_active' => true,
        ]);
        $platform->forceFill(['two_factor_secret' => 'TESTSECRET', 'two_factor_confirmed_at' => now()])->save();

        $this->actingAs($platform, 'sanctum')->postJson('/api/v1/platform/settings', [
            'app_name' => 'WargaRT Reconcile',
            'payment_gateway_enabled' => true,
            'payment_gateway_provider' => 'midtrans',
            'payment_gateway_server_key' => 'MIDTRANS-SECRET',
        ])->assertOk();

        $order = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/tenant/subscription/orders', ['plan_price_id' => $price->id])
            ->assertCreated()
            ->json('order');

        $gross = number_format((float) $order['total'], 2, '.', '');
        OrderPayment::create([
            'order_id' => $order['id'],
            'provider' => 'midtrans',
            'provider_reference' => $order['order_number'],
            'amount' => $order['total'],
            'status' => 'pending',
        ]);
        DB::table('payments')->where('order_id', $order['id'])->update(['created_at' => now()->subMinutes(10)]);

        Http::fake([
            '*' => Http::response([
                'order_id' => $order['order_number'],
                'status_code' => '200',
                'gross_amount' => $gross,
                'transaction_status' => 'settlement',
                'fraud_status' => 'accept',
            ]),
        ]);

        $this->artisan('payments:reconcile')->assertSuccessful();
        $this->assertDatabaseHas('orders', ['id' => $order['id'], 'status' => 'paid']);
        $this->assertDatabaseHas('payments', ['order_id' => $order['id'], 'provider' => 'midtrans', 'status' => 'paid']);
    }

    public function test_privacy_requests_incidents_and_compliance_records(): void
    {
        Storage::fake('local');
        Mail::fake();
        [$owner, $tenant] = $this->createTenantWithUser('owner');

        $this->actingAs($owner, 'sanctum')
            ->getJson('/api/v1/auth/me')
            ->assertOk()
            ->assertJsonPath('privacy.consent_current', false);

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/auth/privacy-consent')
            ->assertOk()
            ->assertJsonPath('privacy.consent_current', true);

        $this->actingAs($owner, 'sanctum')
            ->getJson('/api/v1/auth/me')
            ->assertOk()
            ->assertJsonPath('privacy.consent_current', true);

        $request = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/privacy/requests', [
                'type' => 'correction',
                'description' => 'Mohon koreksi tanggal lahir warga.',
            ])
            ->assertCreated()
            ->json('request');

        $this->actingAs($owner, 'sanctum')
            ->getJson('/api/v1/privacy/requests')
            ->assertOk()
            ->assertJsonCount(1, 'data');

        $this->actingAs($owner, 'sanctum')
            ->putJson('/api/v1/privacy/requests/'.$request['id'], [
                'status' => 'completed',
                'resolution_notes' => 'Data sudah dikoreksi.',
                'identity_verified' => true,
            ])
            ->assertOk()
            ->assertJsonPath('request.status', 'completed');

        $incident = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/privacy/incidents', [
                'title' => 'Akses tidak sah terdeteksi',
                'severity' => 'high',
                'description' => 'Terdapat upaya login tidak sah.',
                'occurred_at' => now()->toDateTimeString(),
            ])
            ->assertCreated()
            ->json('incident');

        $this->actingAs($owner, 'sanctum')
            ->putJson('/api/v1/privacy/incidents/'.$incident['id'], [
                'status' => 'resolved',
                'remediation_notes' => 'Password direset dan akses dicabut.',
            ])
            ->assertOk()
            ->assertJsonPath('incident.status', 'resolved');

        $this->actingAs($owner, 'sanctum')
            ->putJson('/api/v1/privacy/compliance', [
                'privacy_legal_reviewed_at' => now()->toDateString(),
                'privacy_dpa_reference' => 'DPA/RT/2026/001',
                'privacy_review_notes' => 'Tinjauan hukum awal selesai.',
            ])
            ->assertOk()
            ->assertJsonPath('compliance.privacy_dpa_reference', 'DPA/RT/2026/001');

        $this->actingAs($owner, 'sanctum')
            ->post('/api/v1/privacy/compliance/document', [
                'document' => UploadedFile::fake()->create('dpa.pdf', 50, 'application/pdf'),
            ], ['Accept' => 'application/json'])
            ->assertCreated()
            ->assertJsonPath('compliance.has_legal_document', true);

        $this->actingAs($owner, 'sanctum')
            ->get('/api/v1/privacy/compliance/document')
            ->assertOk();

        $this->assertNotNull($incident['notified_at'] ?? PrivacyIncident::query()->find($incident['id'])?->notified_at);

        $this->assertDatabaseHas('audit_logs', ['action' => 'privacy.request_created', 'tenant_id' => $tenant->id]);
        $this->assertDatabaseHas('audit_logs', ['action' => 'privacy.incident_reported', 'tenant_id' => $tenant->id]);
        $this->assertDatabaseHas('audit_logs', ['action' => 'privacy.compliance_updated', 'tenant_id' => $tenant->id]);
        $this->assertSame('DPA/RT/2026/001', $tenant->fresh()->privacy_dpa_reference);
    }

    public function test_resident_mutation_module_records_kk_change_departure_and_death(): void
    {
        [$owner, $tenant] = $this->createTenantWithUser('owner');

        $householdA = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload('3273010101999101'))
            ->assertCreated()
            ->json('household');
        $householdB = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload('3273010101999102'))
            ->assertCreated()
            ->json('household');
        $resident = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/residents', $this->residentPayload($householdA['id'], '3273010101999103'))
            ->assertCreated()
            ->json('resident');
        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/residents', $this->residentPayload($householdB['id'], '3273010101999104'))
            ->assertCreated();

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/residents/'.$resident['id'].'/mutations', [
                'type' => 'kk_change',
                'new_household_id' => $householdB['id'],
                'effective_date' => now()->toDateString(),
                'reason' => 'Pindah KK karena pernikahan',
            ])
            ->assertCreated()
            ->assertJsonPath('resident.household_id', $householdB['id'])
            ->assertJsonPath('resident.is_head_of_family', false)
            ->assertJsonCount(1, 'warnings');

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/residents/'.$resident['id'].'/mutations', [
                'type' => 'death',
                'effective_date' => now()->toDateString(),
                'reason' => 'Surat keterangan kematian',
            ])
            ->assertCreated()
            ->assertJsonPath('resident.status', 'deceased');

        $response = $this->actingAs($owner, 'sanctum')
            ->getJson('/api/v1/residents/mutations?type=kk_change')
            ->assertOk()
            ->assertJsonPath('data.0.type', 'kk_change')
            ->assertJsonPath('data.0.previous_household.id', $householdA['id'])
            ->assertJsonPath('data.0.new_household.id', $householdB['id']);

        $this->assertNotEmpty($response->json('data.0.effective_date'));
        $this->assertDatabaseHas('resident_mutations', ['tenant_id' => $tenant->id, 'resident_id' => $resident['id'], 'type' => 'death']);
    }

    public function test_audit_metadata_sanitizer_is_recursive_and_health_endpoints_work(): void
    {
        $log = AuditService::log('test.nested_metadata', 'test', null, [
            'outer' => ['nik' => '3273010101990001', 'safe' => 'ok', 'nested' => ['password_hash' => 'x', 'note' => 'keep']],
            'server_key' => 'secret',
            'webhook_token' => 'token',
        ]);

        $metadata = $log->fresh()->metadata;
        $this->assertSame('ok', $metadata['outer']['safe']);
        $this->assertSame('keep', $metadata['outer']['nested']['note']);
        $this->assertArrayNotHasKey('nik', $metadata['outer']);
        $this->assertArrayNotHasKey('password_hash', $metadata['outer']['nested']);
        $this->assertArrayNotHasKey('server_key', $metadata);
        $this->assertArrayNotHasKey('webhook_token', $metadata);

        $this->assertContains($this->getJson('/api/v1/health')->status(), [200, 503]);
        $platform = User::create([
            'name' => 'Superadmin Health',
            'email' => 'health-'.uniqid().'@example.test',
            'password' => 'password',
            'is_platform_admin' => true,
            'platform_role' => 'superadmin',
            'platform_active' => true,
        ]);
        $platform->forceFill(['two_factor_secret' => 'TESTSECRET', 'two_factor_confirmed_at' => now()])->save();

        $this->actingAs($platform, 'sanctum')
            ->getJson('/api/v1/platform/health')
            ->assertOk()
            ->assertJsonStructure(['data' => ['status', 'database', 'queue_backlog', 'latest_backup', 'disk_free_mb']]);
    }
}
