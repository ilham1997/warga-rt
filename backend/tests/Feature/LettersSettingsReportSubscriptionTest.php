<?php

namespace Tests\Feature;

use App\Models\PlanPrice;
use App\Models\Resident;
use App\Models\TenantUser;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class LettersSettingsReportSubscriptionTest extends TestCase
{
    use RefreshDatabase, TenantFixtures;

    public function test_owner_can_create_and_download_letter_but_admin_cannot(): void
    {
        [$owner, $tenant] = $this->createTenantWithUser('owner');

        $household = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload('3273010101997001'))
            ->assertCreated()
            ->json('household');

        $resident = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/residents', $this->residentPayload($household['id'], '3273010101997002'))
            ->assertCreated()
            ->json('resident');

        $letter = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/letters', [
                'resident_id' => $resident['id'],
                'letter_type' => 'domisili',
                'recipient' => 'Kantor Kelurahan',
                'purpose' => 'Pengurusan administrasi kependudukan.',
                'letter_date' => now()->toDateString(),
                'details' => ['keterangan' => 'Warga tetap berdomisili di alamat tersebut.'],
            ])
            ->assertCreated()
            ->assertJsonPath('letter.letter_type', 'domisili')
            ->json('letter');

        $this->assertStringStartsWith('001/', $letter['letter_number']);

        $pdf = $this->actingAs($owner, 'sanctum')
            ->get('/api/v1/letters/'.$letter['id'].'/pdf')
            ->assertOk()
            ->assertHeader('content-type', 'application/pdf');

        $this->assertStringStartsWith('%PDF-', $pdf->getContent());

        $docx = $this->actingAs($owner, 'sanctum')
            ->get('/api/v1/letters/'.$letter['id'].'/docx')
            ->assertOk();

        $this->assertStringStartsWith('PK', $docx->getContent());

        $admin = User::create([
            'name' => 'Admin Surat',
            'email' => 'admin-surat-'.uniqid().'@example.test',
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
            ->getJson('/api/v1/letters')
            ->assertForbidden();
    }

    public function test_admin_sees_masked_identifiers_and_cannot_overwrite_them(): void
    {
        [$owner, $tenant] = $this->createTenantWithUser('owner');

        $household = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload('3273010101997101'))
            ->assertCreated()
            ->json('household');

        $resident = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/residents', $this->residentPayload($household['id'], '3273010101997102'))
            ->assertCreated()
            ->json('resident');

        $admin = User::create([
            'name' => 'Admin Warga',
            'email' => 'admin-warga-'.uniqid().'@example.test',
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
            ->getJson('/api/v1/residents/'.$resident['id'])
            ->assertOk()
            ->assertJsonPath('resident.nik', '************7102')
            ->assertJsonPath('resident.nik_full', null);

        $this->actingAs($admin, 'sanctum')
            ->putJson('/api/v1/residents/'.$resident['id'], [
                ...$this->residentPayload($household['id'], '3273010101997199'),
                'nik' => '3273010101997199',
                'full_name' => 'Nama Diubah Admin',
            ])
            ->assertOk();

        $this->assertDatabaseHas('residents', [
            'id' => $resident['id'],
            'full_name' => 'Nama Diubah Admin',
        ]);

        $this->assertSame(
            '3273010101997102',
            Resident::query()->findOrFail($resident['id'])->nik,
        );
    }

    public function test_household_report_contains_family_members_for_owner(): void
    {
        [$owner] = $this->createTenantWithUser('owner');

        $household = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload('3273010101997201'))
            ->assertCreated()
            ->json('household');

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/residents', $this->residentPayload($household['id'], '3273010101997202'))
            ->assertCreated();

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/residents', [
                ...$this->residentPayload($household['id'], '3273010101997203'),
                'full_name' => 'Anggota Keluarga',
                'relationship' => 'anak',
                'is_head_of_family' => false,
            ])
            ->assertCreated();

        $this->actingAs($owner, 'sanctum')
            ->getJson('/api/v1/reports/households?q=7201')
            ->assertOk()
            ->assertJsonPath('data.0.kk_number', '3273010101997201')
            ->assertJsonCount(2, 'data.0.residents')
            ->assertJsonPath('data.0.residents.0.full_name', 'Warga Uji');
    }

    public function test_public_and_platform_settings_and_subscription_renewal(): void
    {
        [$owner, $tenant, $plan] = $this->createTenantWithUser('owner');

        $this->getJson('/api/v1/settings/public')
            ->assertOk()
            ->assertJsonPath('data.app_name', 'WargaRT')
            ->assertJsonStructure(['data' => ['app_name', 'app_description', 'logo_url']]);

        $platform = User::create([
            'name' => 'Superadmin Pengaturan',
            'email' => 'platform-settings-'.uniqid().'@example.test',
            'password' => 'password',
            'is_platform_admin' => true,
        ]);
        $platform->forceFill(['two_factor_secret' => 'TESTSECRET', 'two_factor_confirmed_at' => now()])->save();

        $this->actingAs($platform, 'sanctum')
            ->postJson('/api/v1/platform/settings', [
                'app_name' => 'Warga RT Digital',
                'app_description' => 'Deskripsi baru aplikasi.',
            ])
            ->assertOk()
            ->assertJsonPath('data.app_name', 'Warga RT Digital');

        $this->getJson('/api/v1/settings/public')
            ->assertOk()
            ->assertJsonPath('data.app_name', 'Warga RT Digital');

        $price = PlanPrice::create([
            'plan_id' => $plan->id,
            'purchase_type' => 'subscription',
            'billing_interval' => 'monthly',
            'price' => 149000,
            'currency' => 'IDR',
            'duration_days' => 30,
            'is_active' => true,
        ]);

        $orderResponse = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/tenant/subscription/orders', [
                'plan_price_id' => $price->id,
            ])
            ->assertCreated()
            ->assertJsonPath('order.total', 149000)
            ->assertJsonPath('order.status', 'pending');

        $this->assertDatabaseHas('orders', [
            'tenant_id' => $tenant->id,
            'status' => 'pending',
        ]);
        $this->assertDatabaseMissing('subscriptions', ['tenant_id' => $tenant->id]);

        $this->actingAs($platform, 'sanctum')
            ->postJson('/api/v1/platform/orders/'.$orderResponse->json('order.id').'/mark-paid')
            ->assertOk()
            ->assertJsonPath('order.status', 'paid');

        $this->assertDatabaseHas('orders', [
            'tenant_id' => $tenant->id,
            'status' => 'paid',
        ]);
        $this->assertDatabaseHas('subscriptions', [
            'tenant_id' => $tenant->id,
            'plan_id' => $plan->id,
            'plan_price_id' => $price->id,
            'status' => 'active',
        ]);
    }
}
