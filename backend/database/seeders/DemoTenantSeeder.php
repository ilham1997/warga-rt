<?php

namespace Database\Seeders;

use App\Enums\BillStatus;
use App\Enums\ContributionPaymentStatus;
use App\Models\AuditLog;
use App\Models\ContributionBill;
use App\Models\ContributionType;
use App\Models\Household;
use App\Models\Order;
use App\Models\OrderPayment;
use App\Models\PkhRecord;
use App\Models\Plan;
use App\Models\Resident;
use App\Models\ResidentStatusHistory;
use App\Models\SocialAssessment;
use App\Models\Subscription;
use App\Models\Tenant;
use App\Models\TenantUser;
use App\Models\User;
use App\Services\ContributionService;
use App\Services\TenantProvisioningService;
use App\Support\SensitiveData;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Hash;

class DemoTenantSeeder extends Seeder
{
    public function run(ContributionService $contributions, TenantProvisioningService $provisioner): void
    {
        $owner = User::updateOrCreate(
            ['email' => 'ketua@wargart.id'],
            ['name' => 'Ratna Dewi', 'password' => Hash::make('password')],
        );

        $admin = User::updateOrCreate(
            ['email' => 'admin@wargart.id'],
            ['name' => 'Joko Susilo', 'password' => Hash::make('password')],
        );

        $treasurer = User::updateOrCreate(
            ['email' => 'bendahara@wargart.id'],
            ['name' => 'Siti Rahayu', 'password' => Hash::make('password')],
        );

        $dataOfficer = User::updateOrCreate(
            ['email' => 'petugas@wargart.id'],
            ['name' => 'Teguh Prakoso', 'password' => Hash::make('password')],
        );

        $viewer = User::updateOrCreate(
            ['email' => 'warga@wargart.id'],
            ['name' => 'Hendra Wijaya', 'password' => Hash::make('password')],
        );

        $tenant = Tenant::updateOrCreate(
            ['slug' => 'rt-05-rw-03-sukamaju'],
            [
                'name' => 'RT 05 / RW 03 Sukamaju',
                'rt_number' => '05',
                'rw_number' => '03',
                'village' => 'Sukamaju',
                'village_code' => '3201062001',
                'district' => 'Jonggol',
                'district_code' => '320106',
                'city' => 'Kabupaten Bogor',
                'regency_code' => '3201',
                'province' => 'Jawa Barat',
                'province_code' => '32',
                'postal_code' => '16830',
                'secretariat_address' => 'Balai RW 03, Jl. Melati No. 1, Sukamaju',
                'head_name' => 'Ratna Dewi',
                'contact_phone' => '0813-2000-0505',
                'latitude' => -6.5950380,
                'longitude' => 106.8166350,
                'status' => 'active',
                'trial_ends_at' => null,
            ],
        );

        $memberships = [
            [$owner, 'owner', true],
            [$admin, 'admin', true],
            [$treasurer, 'treasurer', false],
            [$dataOfficer, 'data_officer', true],
            [$viewer, 'viewer', false],
        ];

        foreach ($memberships as [$user, $role, $socialAccess]) {
            TenantUser::updateOrCreate(
                ['tenant_id' => $tenant->id, 'user_id' => $user->id],
                [
                    'role' => $role,
                    'status' => 'active',
                    'social_access' => $socialAccess,
                    'joined_at' => now()->subMonths(8),
                ],
            );
        }

        $proPlan = Plan::query()->where('code', 'pro')->firstOrFail();
        $starterPlan = Plan::query()->where('code', 'starter')->firstOrFail();

        $tenant->subscriptions()->delete();
        $tenant->licenses()->delete();
        $tenant->entitlements()->delete();

        Subscription::create([
            'tenant_id' => $tenant->id,
            'plan_id' => $proPlan->id,
            'status' => 'active',
            'starts_at' => now()->subDays(20),
            'ends_at' => now()->addDays(345),
        ]);

        Order::query()
            ->whereIn('order_number', ['ORD-DEMO-0001', 'ORD-DEMO-0002'])
            ->delete();

        $proMonthly = $proPlan->prices()
            ->where('purchase_type', 'subscription')
            ->where('billing_interval', 'monthly')
            ->firstOrFail();

        $proYearly = $proPlan->prices()
            ->where('purchase_type', 'subscription')
            ->where('billing_interval', 'yearly')
            ->firstOrFail();

        $paidOrder = Order::create([
            'tenant_id' => $tenant->id,
            'order_number' => 'ORD-DEMO-0001',
            'subtotal' => $proMonthly->price,
            'discount' => 0,
            'total' => $proMonthly->price,
            'status' => 'paid',
            'ordered_at' => now()->subDays(20),
        ]);
        $paidOrder->items()->create([
            'plan_price_id' => $proMonthly->id,
            'quantity' => 1,
            'unit_price' => $proMonthly->price,
            'total_price' => $proMonthly->price,
        ]);
        OrderPayment::create([
            'order_id' => $paidOrder->id,
            'provider' => 'manual',
            'provider_reference' => 'SIM-ORD-DEMO-0001',
            'amount' => $paidOrder->total,
            'status' => 'paid',
            'paid_at' => now()->subDays(20),
        ]);

        $pendingOrder = Order::create([
            'tenant_id' => $tenant->id,
            'order_number' => 'ORD-DEMO-0002',
            'subtotal' => $proYearly->price,
            'discount' => 0,
            'total' => $proYearly->price,
            'status' => 'pending',
            'ordered_at' => now()->subDay(),
        ]);
        $pendingOrder->items()->create([
            'plan_price_id' => $proYearly->id,
            'quantity' => 1,
            'unit_price' => $proYearly->price,
            'total_price' => $proYearly->price,
        ]);

        $provisioner->snapshotEntitlements($tenant->refresh());

        $this->seedHouseholds($tenant, $owner);
        $this->seedContributions($tenant, $contributions, $treasurer);
        $this->seedSocialData($tenant, $dataOfficer);

        AuditLog::create([
            'tenant_id' => $tenant->id,
            'user_id' => $owner->id,
            'action' => 'demo.seeded',
            'entity_type' => Tenant::class,
            'entity_id' => $tenant->id,
            'metadata' => ['plan' => $starterPlan->name, 'note' => 'Data contoh WargaRT dimuat untuk demonstrasi.'],
            'ip_address' => '127.0.0.1',
            'created_at' => now(),
        ]);
    }

    private function seedHouseholds(Tenant $tenant, User $owner): void
    {
        $householdData = [
            [
                'address' => 'Jl. Melati No. 3',
                'status' => 'active',
                'members' => [
                    ['name' => 'Hendra Wijaya', 'relationship' => 'kepala_keluarga', 'gender' => 'L', 'birth_date' => '1982-04-12', 'marital_status' => 'kawin', 'occupation' => 'Karyawan swasta', 'education' => 'SMA/SMK', 'religion' => 'Islam'],
                    ['name' => 'Sri Wahyuni', 'relationship' => 'istri_suami', 'gender' => 'P', 'birth_date' => '1985-08-23', 'marital_status' => 'kawin', 'occupation' => 'Ibu rumah tangga', 'education' => 'D3', 'religion' => 'Islam'],
                    ['name' => 'Rizky Wijaya', 'relationship' => 'anak', 'gender' => 'L', 'birth_date' => '2012-02-14', 'marital_status' => 'belum_kawin', 'occupation' => 'Pelajar', 'education' => 'SMP', 'religion' => 'Islam'],
                    ['name' => 'Alya Wijaya', 'relationship' => 'anak', 'gender' => 'P', 'birth_date' => '2017-11-03', 'marital_status' => 'belum_kawin', 'occupation' => 'Pelajar', 'education' => 'SD', 'religion' => 'Islam'],
                ],
            ],
            [
                'address' => 'Jl. Melati No. 5',
                'status' => 'active',
                'members' => [
                    ['name' => 'Siti Aminah', 'relationship' => 'kepala_keluarga', 'gender' => 'P', 'birth_date' => '1975-01-19', 'marital_status' => 'cerai_mati', 'occupation' => 'Pedagang', 'education' => 'SMA/SMK', 'religion' => 'Islam'],
                    ['name' => 'Fajar Nugroho', 'relationship' => 'anak', 'gender' => 'L', 'birth_date' => '2004-06-30', 'marital_status' => 'belum_kawin', 'occupation' => 'Mahasiswa', 'education' => 'SMA/SMK', 'religion' => 'Islam'],
                    ['name' => 'Nabila Aminah', 'relationship' => 'anak', 'gender' => 'P', 'birth_date' => '2009-09-17', 'marital_status' => 'belum_kawin', 'occupation' => 'Pelajar', 'education' => 'SMA/SMK', 'religion' => 'Islam'],
                ],
            ],
            [
                'address' => 'Jl. Kenanga No. 7',
                'status' => 'active',
                'members' => [
                    ['name' => 'Agus Pratama', 'relationship' => 'kepala_keluarga', 'gender' => 'L', 'birth_date' => '1988-07-08', 'marital_status' => 'kawin', 'occupation' => 'Ojek online', 'education' => 'SMA/SMK', 'religion' => 'Islam'],
                    ['name' => 'Dewi Lestari', 'relationship' => 'istri_suami', 'gender' => 'P', 'birth_date' => '1990-12-01', 'marital_status' => 'kawin', 'occupation' => 'Penjahit', 'education' => 'SMP', 'religion' => 'Islam'],
                    ['name' => 'Bayu Pratama', 'relationship' => 'anak', 'gender' => 'L', 'birth_date' => '2016-03-22', 'marital_status' => 'belum_kawin', 'occupation' => 'Pelajar', 'education' => 'SD', 'religion' => 'Islam'],
                    ['name' => 'Citra Pratama', 'relationship' => 'anak', 'gender' => 'P', 'birth_date' => '2020-10-05', 'marital_status' => 'belum_kawin', 'occupation' => '-', 'education' => 'Belum sekolah', 'religion' => 'Islam'],
                ],
            ],
            [
                'address' => 'Jl. Kenanga No. 9',
                'status' => 'active',
                'members' => [
                    ['name' => 'Budi Santoso', 'relationship' => 'kepala_keluarga', 'gender' => 'L', 'birth_date' => '1979-05-11', 'marital_status' => 'kawin', 'occupation' => 'PNS', 'education' => 'S1', 'religion' => 'Islam'],
                    ['name' => 'Retno Wulandari', 'relationship' => 'istri_suami', 'gender' => 'P', 'birth_date' => '1981-02-18', 'marital_status' => 'kawin', 'occupation' => 'Guru', 'education' => 'S1', 'religion' => 'Islam'],
                    ['name' => 'Dimas Santoso', 'relationship' => 'anak', 'gender' => 'L', 'birth_date' => '2007-08-25', 'marital_status' => 'belum_kawin', 'occupation' => 'Mahasiswa', 'education' => 'SMA/SMK', 'religion' => 'Islam'],
                ],
            ],
            [
                'address' => 'Jl. Anggrek No. 2',
                'status' => 'active',
                'members' => [
                    ['name' => 'Darmawan Putra', 'relationship' => 'kepala_keluarga', 'gender' => 'L', 'birth_date' => '1983-03-03', 'marital_status' => 'kawin', 'occupation' => 'Wiraswasta', 'education' => 'D3', 'religion' => 'Kristen'],
                    ['name' => 'Lilis Suryani', 'relationship' => 'istri_suami', 'gender' => 'P', 'birth_date' => '1987-06-14', 'marital_status' => 'kawin', 'occupation' => 'Karyawan toko', 'education' => 'SMA/SMK', 'religion' => 'Kristen'],
                    ['name' => 'Aditya Putra', 'relationship' => 'anak', 'gender' => 'L', 'birth_date' => '2014-01-09', 'marital_status' => 'belum_kawin', 'occupation' => 'Pelajar', 'education' => 'SD', 'religion' => 'Kristen'],
                    ['name' => 'Putri Putra', 'relationship' => 'anak', 'gender' => 'P', 'birth_date' => '2018-05-28', 'marital_status' => 'belum_kawin', 'occupation' => 'Pelajar', 'education' => 'SD', 'religion' => 'Kristen'],
                    ['name' => 'Sukarno Putra', 'relationship' => 'orang_tua', 'gender' => 'L', 'birth_date' => '1954-12-10', 'marital_status' => 'kawin', 'occupation' => 'Pensiunan', 'education' => 'SMA/SMK', 'religion' => 'Kristen'],
                ],
            ],
            [
                'address' => 'Jl. Anggrek No. 4',
                'status' => 'active',
                'members' => [
                    ['name' => 'Nurul Hidayah', 'relationship' => 'kepala_keluarga', 'gender' => 'P', 'birth_date' => '1992-09-21', 'marital_status' => 'cerai_hidup', 'occupation' => 'Karyawan swasta', 'education' => 'S1', 'religion' => 'Islam'],
                    ['name' => 'Salma Hidayah', 'relationship' => 'anak', 'gender' => 'P', 'birth_date' => '2021-07-04', 'marital_status' => 'belum_kawin', 'occupation' => '-', 'education' => 'Belum sekolah', 'religion' => 'Islam'],
                ],
            ],
            [
                'address' => 'Jl. Mawar No. 1',
                'status' => 'active',
                'members' => [
                    ['name' => 'Ratna Dewi', 'relationship' => 'kepala_keluarga', 'gender' => 'P', 'birth_date' => '1984-10-15', 'marital_status' => 'kawin', 'occupation' => 'Wiraswasta', 'education' => 'S1', 'religion' => 'Islam'],
                    ['name' => 'Arif Hidayat', 'relationship' => 'istri_suami', 'gender' => 'L', 'birth_date' => '1981-12-07', 'marital_status' => 'kawin', 'occupation' => 'Karyawan BUMN', 'education' => 'S1', 'religion' => 'Islam'],
                    ['name' => 'Nadia Hidayat', 'relationship' => 'anak', 'gender' => 'P', 'birth_date' => '2010-04-26', 'marital_status' => 'belum_kawin', 'occupation' => 'Pelajar', 'education' => 'SMP', 'religion' => 'Islam'],
                    ['name' => 'Fikri Hidayat', 'relationship' => 'anak', 'gender' => 'L', 'birth_date' => '2015-08-13', 'marital_status' => 'belum_kawin', 'occupation' => 'Pelajar', 'education' => 'SD', 'religion' => 'Islam'],
                ],
            ],
            [
                'address' => 'Jl. Mawar No. 3',
                'status' => 'active',
                'members' => [
                    ['name' => 'Joko Susilo', 'relationship' => 'kepala_keluarga', 'gender' => 'L', 'birth_date' => '1972-02-02', 'marital_status' => 'kawin', 'occupation' => 'Pensiunan TNI', 'education' => 'SMA/SMK', 'religion' => 'Islam'],
                    ['name' => 'Endang Susilowati', 'relationship' => 'istri_suami', 'gender' => 'P', 'birth_date' => '1976-11-11', 'marital_status' => 'kawin', 'occupation' => 'Ibu rumah tangga', 'education' => 'SMA/SMK', 'religion' => 'Islam'],
                    ['name' => 'Galih Susilo', 'relationship' => 'anak', 'gender' => 'L', 'birth_date' => '2001-06-06', 'marital_status' => 'belum_kawin', 'occupation' => 'Karyawan swasta', 'education' => 'S1', 'religion' => 'Islam'],
                ],
            ],
            [
                'address' => 'Jl. Dahlia No. 6',
                'status' => 'active',
                'members' => [
                    ['name' => 'Siti Rahayu', 'relationship' => 'kepala_keluarga', 'gender' => 'P', 'birth_date' => '1978-03-27', 'marital_status' => 'cerai_mati', 'occupation' => 'Bendahara RT', 'education' => 'D3', 'religion' => 'Islam'],
                    ['name' => 'Intan Rahayu', 'relationship' => 'anak', 'gender' => 'P', 'birth_date' => '2006-07-19', 'marital_status' => 'belum_kawin', 'occupation' => 'Mahasiswa', 'education' => 'SMA/SMK', 'religion' => 'Islam'],
                    ['name' => 'Raka Rahayu', 'relationship' => 'anak', 'gender' => 'L', 'birth_date' => '2011-09-02', 'marital_status' => 'belum_kawin', 'occupation' => 'Pelajar', 'education' => 'SMP', 'religion' => 'Islam'],
                ],
            ],
            [
                'address' => 'Jl. Dahlia No. 8',
                'status' => 'active',
                'members' => [
                    ['name' => 'Teguh Prakoso', 'relationship' => 'kepala_keluarga', 'gender' => 'L', 'birth_date' => '1986-01-30', 'marital_status' => 'kawin', 'occupation' => 'Petugas pendataan', 'education' => 'S1', 'religion' => 'Islam'],
                    ['name' => 'Maya Anggraini', 'relationship' => 'istri_suami', 'gender' => 'P', 'birth_date' => '1989-04-22', 'marital_status' => 'kawin', 'occupation' => 'Apoteker', 'education' => 'S1', 'religion' => 'Islam'],
                    ['name' => 'Salsa Anggraini', 'relationship' => 'anak', 'gender' => 'P', 'birth_date' => '2019-12-12', 'marital_status' => 'belum_kawin', 'occupation' => '-', 'education' => 'TK', 'religion' => 'Islam'],
                ],
            ],
            [
                'address' => 'Jl. Melati No. 11',
                'status' => 'active',
                'members' => [
                    ['name' => 'Slamet Riyadi', 'relationship' => 'kepala_keluarga', 'gender' => 'L', 'birth_date' => '1969-08-17', 'marital_status' => 'kawin', 'occupation' => 'Tukang bangunan', 'education' => 'SD', 'religion' => 'Islam'],
                    ['name' => 'Sumarni', 'relationship' => 'istri_suami', 'gender' => 'P', 'birth_date' => '1973-05-09', 'marital_status' => 'kawin', 'occupation' => 'Ibu rumah tangga', 'education' => 'SD', 'religion' => 'Islam'],
                    ['name' => 'Wahyu Riyadi', 'relationship' => 'anak', 'gender' => 'L', 'birth_date' => '1998-02-24', 'marital_status' => 'kawin', 'occupation' => 'Montir', 'education' => 'SMA/SMK', 'religion' => 'Islam'],
                ],
            ],
            [
                'address' => 'Jl. Kenanga No. 12',
                'status' => 'needs_verification',
                'members' => [
                    ['name' => 'Haryanto', 'relationship' => 'kepala_keluarga', 'gender' => 'L', 'birth_date' => '1987-10-29', 'marital_status' => 'kawin', 'occupation' => 'Buruh harian', 'education' => 'SMP', 'religion' => 'Katolik'],
                    ['name' => 'Fitri Handayani', 'relationship' => 'istri_suami', 'gender' => 'P', 'birth_date' => '1991-01-08', 'marital_status' => 'kawin', 'occupation' => 'Buruh harian', 'education' => 'SMP', 'religion' => 'Katolik'],
                    ['name' => 'Laras Handayani', 'relationship' => 'anak', 'gender' => 'P', 'birth_date' => '2013-06-16', 'marital_status' => 'belum_kawin', 'occupation' => 'Pelajar', 'education' => 'SD', 'religion' => 'Katolik'],
                    ['name' => 'Bima Handayani', 'relationship' => 'anak', 'gender' => 'L', 'birth_date' => '2021-03-15', 'marital_status' => 'belum_kawin', 'occupation' => '-', 'education' => 'Belum sekolah', 'religion' => 'Katolik'],
                ],
            ],
        ];

        $nikCounter = 1;
        $kkCounter = 1;

        foreach ($householdData as $index => $data) {
            $kkNumber = '3273010201'.str_pad((string) $kkCounter, 6, '0', STR_PAD_LEFT);
            $kkCounter++;

            $household = Household::updateOrCreate(
                ['tenant_id' => $tenant->id, 'kk_hash' => SensitiveData::hash($kkNumber)],
                [
                    'kk_number' => $kkNumber,
                    'address' => $data['address'],
                    'latitude' => -6.5950380 + ($index * 0.00035),
                    'longitude' => 106.8166350 + ($index * 0.00045),
                    'rt_number' => '05',
                    'rw_number' => '03',
                    'village' => 'Sukamaju',
                    'village_code' => '3201062001',
                    'district' => 'Jonggol',
                    'district_code' => '320106',
                    'city' => 'Kabupaten Bogor',
                    'regency_code' => '3201',
                    'province' => 'Jawa Barat',
                    'province_code' => '32',
                    'postal_code' => '16830',
                    'kk_issued_at' => Carbon::create(2018 + ($index % 6), (($index * 3) % 12) + 1, 12)->toDateString(),
                    'status' => $data['status'],
                    'notes' => $data['status'] === 'needs_verification' ? 'Perlu verifikasi ulang dokumen KK.' : null,
                ],
            );

            if ($household->residents()->exists()) {
                $nikCounter += count($data['members']);

                continue;
            }

            foreach ($data['members'] as $member) {
                $nik = '3273010101'.str_pad((string) $nikCounter, 6, '0', STR_PAD_LEFT);
                $nikCounter++;

                $resident = Resident::create([
                    'tenant_id' => $tenant->id,
                    'household_id' => $household->id,
                    'nik' => $nik,
                    'full_name' => $member['name'],
                    'gender' => $member['gender'],
                    'birth_place' => 'Bandung',
                    'birth_date' => $member['birth_date'],
                    'relationship' => $member['relationship'],
                    'is_head_of_family' => $member['relationship'] === 'kepala_keluarga',
                    'marital_status' => $member['marital_status'],
                    'religion' => $member['religion'],
                    'citizenship' => 'WNI',
                    'education' => $member['education'],
                    'occupation' => $member['occupation'],
                    'father_name' => $member['relationship'] === 'kepala_keluarga' ? 'Bapak '.explode(' ', $member['name'])[0] : null,
                    'mother_name' => $member['relationship'] === 'kepala_keluarga' ? 'Ibu '.explode(' ', $member['name'])[0] : null,
                    'life_status' => 'alive',
                    'domicile_status' => 'tetap',
                    'housing_status' => $index % 3 === 0 ? 'kontrak' : 'milik',
                    'phone' => $member['relationship'] === 'kepala_keluarga' ? '0812'.str_pad((string) ($index + 1), 8, '0', STR_PAD_LEFT) : null,
                    'moved_in_at' => Carbon::create(2015 + ($index % 5), 1, 5)->toDateString(),
                    'status' => $member['relationship'] === 'anak' && $index === 11 ? 'needs_verification' : 'active',
                    'notes' => $member['relationship'] === 'kepala_keluarga' && $index === 11
                        ? 'Data perlu diverifikasi ulang dengan dokumen terbaru.'
                        : null,
                ]);

                ResidentStatusHistory::create([
                    'tenant_id' => $tenant->id,
                    'resident_id' => $resident->id,
                    'status' => $resident->status,
                    'effective_date' => $resident->moved_in_at?->toDateString() ?? now()->toDateString(),
                    'reason' => 'Pencatatan awal data contoh',
                    'recorded_by' => $owner->id,
                ]);
            }
        }
    }

    private function seedContributions(Tenant $tenant, ContributionService $contributions, User $treasurer): void
    {
        $types = [
            [
                'name' => 'Kebersihan & Keamanan',
                'description' => 'Iuran rutin pengangkutan sampah dan petugas ronda malam RT 05.',
                'default_amount' => 50000,
                'billing_unit' => 'household',
                'frequency' => 'monthly',
                'due_day' => 10,
            ],
            [
                'name' => 'Kas Operasional RT',
                'description' => 'Kebutuhan administrasi surat pengantar dan kegiatan rapat warga.',
                'default_amount' => 25000,
                'billing_unit' => 'household',
                'frequency' => 'monthly',
                'due_day' => 10,
            ],
            [
                'name' => 'Dana Sosial Warga',
                'description' => 'Santunan duka dan bantuan darurat warga sakit di lingkungan RT.',
                'default_amount' => 10000,
                'billing_unit' => 'resident',
                'frequency' => 'monthly',
                'due_day' => 15,
            ],
            [
                'name' => 'Perbaikan Gapura RT 05',
                'description' => 'Iuran insidental pengecatan ulang dan lampu penerangan jalan.',
                'default_amount' => 100000,
                'billing_unit' => 'household',
                'frequency' => 'once',
                'due_day' => 20,
            ],
        ];

        $typeModels = [];

        foreach ($types as $type) {
            $typeModels[$type['name']] = ContributionType::updateOrCreate(
                ['tenant_id' => $tenant->id, 'name' => $type['name']],
                [
                    ...$type,
                    'tenant_id' => $tenant->id,
                    'is_active' => true,
                ],
            );
        }

        if (ContributionBill::query()->where('tenant_id', $tenant->id)->exists()) {
            $this->ensureSomePayments($tenant, $contributions, $treasurer);

            return;
        }

        $months = [now()->subMonths(2), now()->subMonth(), now()];

        foreach ($months as $month) {
            $period = $month->format('Y-m');

            foreach (['Kebersihan & Keamanan', 'Kas Operasional RT', 'Dana Sosial Warga'] as $typeName) {
                $contributions->generateBills($tenant, $typeModels[$typeName], $period);
            }
        }

        $contributions->generateBills(
            $tenant,
            $typeModels['Perbaikan Gapura RT 05'],
            now()->format('Y-m'),
        );

        $this->ensureSomePayments($tenant, $contributions, $treasurer);
    }

    private function ensureSomePayments(Tenant $tenant, ContributionService $contributions, User $treasurer): void
    {
        $bills = ContributionBill::query()
            ->where('tenant_id', $tenant->id)
            ->orderBy('period')
            ->orderBy('due_date')
            ->get();

        foreach ($bills as $index => $bill) {
            if ($bill->status === BillStatus::Cancelled) {
                continue;
            }

            if ($bill->payments()->where('status', ContributionPaymentStatus::Valid)->exists()) {
                continue;
            }

            if ($index % 6 === 0) {
                continue;
            }

            $amount = $index % 4 === 0
                ? round($bill->netAmount() / 2, 2)
                : $bill->netAmount();

            if ($amount <= 0) {
                continue;
            }

            $paidAt = Carbon::createFromFormat('Y-m', $bill->period)->addDays(8)->setTime(9, 0);

            try {
                $contributions->recordPayment($bill, [
                    'amount' => $amount,
                    'paid_at' => $paidAt->toDateTimeString(),
                    'method' => $index % 2 === 0 ? 'transfer' : 'cash',
                    'reference' => $index % 2 === 0 ? 'TRF-'.str_pad((string) (1000 + $index), 5, '0', STR_PAD_LEFT) : null,
                    'notes' => null,
                ], $treasurer);
            } catch (\Throwable) {
                continue;
            }
        }

        $sampleBill = ContributionBill::query()
            ->where('tenant_id', $tenant->id)
            ->whereIn('status', ['partial', 'unpaid'])
            ->first();

        if ($sampleBill !== null && $sampleBill->remainingAmount() > 0) {
            $amount = min(5000, $sampleBill->remainingAmount());

            if ($amount > 0) {
                $payment = $contributions->recordPayment($sampleBill, [
                    'amount' => $amount,
                    'paid_at' => now()->subDay()->toDateTimeString(),
                    'method' => 'cash',
                    'reference' => null,
                    'notes' => 'Pembayaran contoh yang kemudian dibatalkan.',
                ], $treasurer);

                $contributions->cancelPayment($payment);
            }
        }
    }

    private function seedSocialData(Tenant $tenant, User $dataOfficer): void
    {
        if (SocialAssessment::query()->where('tenant_id', $tenant->id)->exists()) {
            return;
        }

        $households = Household::query()
            ->where('tenant_id', $tenant->id)
            ->orderBy('address')
            ->get();

        $deciles = [3, 4, 5, 6, 7, 8];
        $verifications = ['verified_internal', 'verified_internal', 'unverified', 'needs_update', 'verified_internal', 'unverified'];

        foreach ($deciles as $index => $decile) {
            $household = $households->get($index);

            if ($household === null) {
                continue;
            }

            SocialAssessment::create([
                'tenant_id' => $tenant->id,
                'household_id' => $household->id,
                'resident_id' => null,
                'decile' => $decile,
                'source' => 'Musyawarah warga dan data PBD kelurahan',
                'assessed_at' => now()->subDays(30 - $index)->toDateString(),
                'verification_status' => $verifications[$index],
                'recorded_by' => $dataOfficer->id,
                'notes' => 'Data pendataan internal RT, bukan penetapan resmi.',
            ]);
        }

        $pkhData = [
            [2, 'registered', 'PKH-2026-0031', 'verified_internal'],
            [4, 'previously_registered', null, 'verified_internal'],
            [5, 'needs_verification', null, 'unverified'],
            [8, 'not_registered', null, 'verified_internal'],
        ];

        foreach ($pkhData as $index => [$householdIndex, $status, $reference, $verification]) {
            $household = $households->get($householdIndex);

            if ($household === null) {
                continue;
            }

            PkhRecord::create([
                'tenant_id' => $tenant->id,
                'household_id' => $household->id,
                'resident_id' => null,
                'participation_status' => $status,
                'reference_number' => $reference,
                'start_date' => $status === 'registered' ? '2023-01-01' : null,
                'end_date' => $status === 'previously_registered' ? '2024-12-31' : null,
                'source' => 'Pendamping PKH Kecamatan Cibiru',
                'verified_at' => now()->subDays(14 + $index)->toDateString(),
                'verification_status' => $verification,
                'recorded_by' => $dataOfficer->id,
                'notes' => 'Catatan kepesertaan berdasarkan informasi pendamping. Bukan penentu kelayakan.',
            ]);
        }
    }
}
