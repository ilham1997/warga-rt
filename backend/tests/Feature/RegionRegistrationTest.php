<?php

namespace Tests\Feature;

use App\Models\Plan;
use App\Models\Tenant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class RegionRegistrationTest extends TestCase
{
    use RefreshDatabase, TenantFixtures;

    public function test_regions_are_available_by_level(): void
    {
        $this->ensureMinimalRegions();

        $this->getJson('/api/v1/regions/provinces')
            ->assertOk()
            ->assertJsonFragment(['code' => '32', 'name' => 'Jawa Barat']);

        $this->getJson('/api/v1/regions/regencies?province_code=32')
            ->assertOk()
            ->assertJsonFragment(['code' => '3273', 'name' => 'Kota Bandung']);

        $this->getJson('/api/v1/regions/districts?regency_code=3273')
            ->assertOk()
            ->assertJsonFragment(['code' => '327325', 'name' => 'Cibiru']);

        $this->getJson('/api/v1/regions/villages?district_code=327325')
            ->assertOk()
            ->assertJsonFragment(['code' => '3273251002', 'name' => 'Cipadung']);
    }

    public function test_registration_stores_kemendagri_codes_and_resolved_names(): void
    {
        $this->ensureMinimalRegions();

        Plan::create([
            'name' => 'Uji Coba',
            'code' => 'trial',
            'description' => 'Paket uji coba.',
            'is_active' => true,
        ]);

        $response = $this->postJson('/api/v1/auth/register', [
            'tenant_name' => 'RT 10 Uji Wilayah',
            'rt_number' => '10',
            'rw_number' => '04',
            'province_code' => '32',
            'regency_code' => '3273',
            'district_code' => '327325',
            'village_code' => '3273251002',
            'postal_code' => '40614',
            'owner_name' => 'Pemilik Uji',
            'email' => 'region-register@example.test',
            'password' => 'password123',
            'password_confirmation' => 'password123',
            'plan_code' => 'trial',
            'purchase_type' => 'trial',
            'privacy_accepted' => true,
        ])->assertCreated();

        $tenant = Tenant::query()->where('slug', $response->json('tenant.slug'))->firstOrFail();

        $this->assertSame('32', $tenant->province_code);
        $this->assertSame('3273', $tenant->regency_code);
        $this->assertSame('327325', $tenant->district_code);
        $this->assertSame('3273251002', $tenant->village_code);
        $this->assertSame('Jawa Barat', $tenant->province);
        $this->assertSame('Kota Bandung', $tenant->city);
        $this->assertSame('Cibiru', $tenant->district);
        $this->assertSame('Cipadung', $tenant->village);
        $this->assertDatabaseHas('privacy_consents', [
            'tenant_id' => $tenant->id,
            'policy_version' => config('privacy.policy_version'),
        ]);
    }

    public function test_registration_rejects_region_outside_parent_hierarchy(): void
    {
        $this->ensureMinimalRegions();

        Plan::create([
            'name' => 'Uji Coba',
            'code' => 'trial',
            'description' => 'Paket uji coba.',
            'is_active' => true,
        ]);

        $this->postJson('/api/v1/auth/register', [
            'tenant_name' => 'RT 11 Uji Wilayah',
            'rt_number' => '11',
            'rw_number' => '04',
            'province_code' => '32',
            'regency_code' => '3273',
            'district_code' => '327325',
            'village_code' => '9999999999',
            'owner_name' => 'Pemilik Uji',
            'email' => 'region-invalid@example.test',
            'password' => 'password123',
            'password_confirmation' => 'password123',
            'plan_code' => 'trial',
            'purchase_type' => 'trial',
            'privacy_accepted' => true,
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('village_code');
    }
}
