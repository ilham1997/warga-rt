<?php

namespace Tests\Feature;

use App\Models\District;
use App\Models\License;
use App\Models\Plan;
use App\Models\Province;
use App\Models\Regency;
use App\Models\Tenant;
use App\Models\TenantUser;
use App\Models\User;
use App\Models\Village;
use Illuminate\Support\Str;

trait TenantFixtures
{
    /**
     * @return array{0: User, 1: Tenant, 2: Plan}
     */
    protected function createTenantWithUser(string $role = 'owner', bool $socialAccess = false, string $status = 'active'): array
    {
        $this->ensureMinimalRegions();

        $plan = $this->createPlan();

        $tenant = Tenant::create([
            'name' => 'RT Uji '.Str::random(4),
            'slug' => 'rt-uji-'.Str::lower(Str::random(10)),
            'rt_number' => '01',
            'rw_number' => '02',
            'village' => 'Desa Uji',
            'district' => 'Kecamatan Uji',
            'city' => 'Kota Uji',
            'province' => 'Provinsi Uji',
            'status' => $status,
        ]);

        $user = User::create([
            'name' => 'Pengguna '.Str::random(4),
            'email' => Str::lower(Str::random(10)).'@example.test',
            'password' => 'password',
        ]);

        TenantUser::create([
            'tenant_id' => $tenant->id,
            'user_id' => $user->id,
            'role' => $role,
            'status' => 'active',
            'social_access' => $socialAccess,
            'joined_at' => now(),
        ]);

        License::create([
            'tenant_id' => $tenant->id,
            'plan_id' => $plan->id,
            'license_key' => 'WRT-'.Str::upper(Str::random(12)),
            'status' => 'active',
            'issued_at' => now(),
            'expires_at' => null,
        ]);

        return [$user, $tenant, $plan];
    }

    protected function createPlan(string $codePrefix = 'test'): Plan
    {
        $plan = Plan::create([
            'name' => 'Paket Uji',
            'code' => $codePrefix.'-'.Str::lower(Str::random(8)),
            'description' => 'Paket untuk pengujian.',
            'is_active' => true,
        ]);

        $plan->features()->createMany([
            ['feature_key' => 'max_households', 'value' => '1000'],
            ['feature_key' => 'max_residents', 'value' => '5000'],
            ['feature_key' => 'max_users', 'value' => '10'],
            ['feature_key' => 'data_export', 'value' => 'true'],
            ['feature_key' => 'advanced_reports', 'value' => 'true'],
        ]);

        return $plan;
    }

    /**
     * @return array<string, string>
     */
    protected function householdPayload(string $kkNumber = '3273010101990001'): array
    {
        return [
            'kk_number' => $kkNumber,
            'address' => 'Jl. Uji No. 1',
            'rt_number' => '01',
            'rw_number' => '02',
            'province_code' => '32',
            'regency_code' => '3273',
            'district_code' => '327325',
            'village_code' => '3273251002',
            'province' => 'Jawa Barat',
            'city' => 'Kota Bandung',
            'district' => 'Cibiru',
            'village' => 'Cipadung',
            'postal_code' => '40111',
            'kk_issued_at' => '2020-01-15',
            'status' => 'active',
            'notes' => 'Data uji.',
        ];
    }

    protected function ensureMinimalRegions(): void
    {
        Province::firstOrCreate(['code' => '32'], ['name' => 'Jawa Barat']);
        Regency::firstOrCreate(['code' => '3273'], ['province_code' => '32', 'name' => 'Kota Bandung']);
        District::firstOrCreate(['code' => '327325'], ['regency_code' => '3273', 'name' => 'Cibiru']);
        Village::firstOrCreate(['code' => '3273251002'], ['district_code' => '327325', 'name' => 'Cipadung']);
    }

    /**
     * @return array<string, mixed>
     */
    protected function residentPayload(string $householdId, string $nik = '3273010101990001'): array
    {
        return [
            'household_id' => $householdId,
            'nik' => $nik,
            'full_name' => 'Warga Uji',
            'gender' => 'L',
            'birth_place' => 'Kota Uji',
            'birth_date' => '1990-01-01',
            'relationship' => 'kepala_keluarga',
            'is_head_of_family' => true,
            'marital_status' => 'kawin',
            'religion' => 'Islam',
            'citizenship' => 'WNI',
            'education' => 'S1',
            'occupation' => 'Karyawan',
            'life_status' => 'alive',
            'domicile_status' => 'tetap',
            'housing_status' => 'milik',
            'status' => 'active',
        ];
    }
}
