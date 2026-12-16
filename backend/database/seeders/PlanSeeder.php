<?php

namespace Database\Seeders;

use App\Enums\BillingInterval;
use App\Enums\PurchaseType;
use App\Models\Plan;
use Illuminate\Database\Seeder;

class PlanSeeder extends Seeder
{
    public function run(): void
    {
        $plans = [
            [
                'name' => 'Uji Coba',
                'code' => 'trial',
                'description' => 'Coba seluruh alur inti WargaRT selama 14 hari dengan batas data ringan.',
                'is_active' => true,
                'prices' => [
                    [
                        'purchase_type' => PurchaseType::Trial,
                        'billing_interval' => null,
                        'price' => 0,
                        'duration_days' => 14,
                    ],
                ],
                'features' => [
                    'max_households' => '30',
                    'max_residents' => '120',
                    'max_users' => '2',
                    'modules' => 'households,residents,contributions,social',
                    'data_export' => 'false',
                    'advanced_reports' => 'false',
                    'custom_branding' => 'false',
                    'support_level' => 'community',
                    'storage_limit_mb' => '100',
                ],
            ],
            [
                'name' => 'Starter',
                'code' => 'starter',
                'description' => 'Untuk RT yang baru memindahkan pendataan dari buku dan spreadsheet ke sistem.',
                'is_active' => true,
                'prices' => [
                    [
                        'purchase_type' => PurchaseType::Subscription,
                        'billing_interval' => BillingInterval::Monthly,
                        'price' => 49000,
                        'duration_days' => 30,
                    ],
                    [
                        'purchase_type' => PurchaseType::Subscription,
                        'billing_interval' => BillingInterval::Yearly,
                        'price' => 490000,
                        'duration_days' => 365,
                    ],
                ],
                'features' => [
                    'max_households' => '200',
                    'max_residents' => '800',
                    'max_users' => '3',
                    'modules' => 'households,residents,contributions,social,exports',
                    'data_export' => 'true',
                    'advanced_reports' => 'false',
                    'custom_branding' => 'false',
                    'support_level' => 'email',
                    'storage_limit_mb' => '500',
                ],
            ],
            [
                'name' => 'Pro',
                'code' => 'pro',
                'description' => 'Untuk RT dengan volume warga besar, beberapa petugas, dan kebutuhan laporan lengkap.',
                'is_active' => true,
                'prices' => [
                    [
                        'purchase_type' => PurchaseType::Subscription,
                        'billing_interval' => BillingInterval::Monthly,
                        'price' => 99000,
                        'duration_days' => 30,
                    ],
                    [
                        'purchase_type' => PurchaseType::Subscription,
                        'billing_interval' => BillingInterval::Yearly,
                        'price' => 990000,
                        'duration_days' => 365,
                    ],
                ],
                'features' => [
                    'max_households' => '1000',
                    'max_residents' => '5000',
                    'max_users' => '10',
                    'modules' => 'households,residents,contributions,social,reports,imports,exports,letters,templates,portal',
                    'data_export' => 'true',
                    'advanced_reports' => 'true',
                    'custom_branding' => 'true',
                    'support_level' => 'priority',
                    'storage_limit_mb' => '5000',
                    'resident_portal' => 'true',
                ],
            ],
            [
                'name' => 'Lifetime Basic',
                'code' => 'lifetime-basic',
                'description' => 'Hak pakai permanen fitur inti untuk satu RT. Hosting, backup, dan maintenance diatur terpisah.',
                'is_active' => true,
                'prices' => [
                    [
                        'purchase_type' => PurchaseType::Lifetime,
                        'billing_interval' => BillingInterval::OneTime,
                        'price' => 1490000,
                        'duration_days' => null,
                    ],
                ],
                'features' => [
                    'max_households' => '200',
                    'max_residents' => '800',
                    'max_users' => '3',
                    'modules' => 'households,residents,contributions,social,letters,portal',
                    'data_export' => 'false',
                    'advanced_reports' => 'false',
                    'custom_branding' => 'false',
                    'support_level' => 'best_effort',
                    'storage_limit_mb' => '500',
                    'resident_portal' => 'true',
                ],
            ],
            [
                'name' => 'Lifetime Pro',
                'code' => 'lifetime-pro',
                'description' => 'Hak pakai permanen fitur Pro sesuai versi yang dijanjikan pada lisensi.',
                'is_active' => true,
                'prices' => [
                    [
                        'purchase_type' => PurchaseType::Lifetime,
                        'billing_interval' => BillingInterval::OneTime,
                        'price' => 3990000,
                        'duration_days' => null,
                    ],
                ],
                'features' => [
                    'max_households' => '2000',
                    'max_residents' => '10000',
                    'max_users' => '15',
                    'modules' => 'households,residents,contributions,social,reports,imports,exports,letters,templates,portal',
                    'data_export' => 'true',
                    'advanced_reports' => 'true',
                    'custom_branding' => 'true',
                    'support_level' => 'priority',
                    'storage_limit_mb' => '10000',
                    'resident_portal' => 'true',
                ],
            ],
        ];

        foreach ($plans as $planData) {
            $plan = Plan::updateOrCreate(
                ['code' => $planData['code']],
                [
                    'name' => $planData['name'],
                    'description' => $planData['description'],
                    'is_active' => $planData['is_active'],
                ],
            );

            foreach ($planData['prices'] as $price) {
                $plan->prices()->updateOrCreate(
                    [
                        'purchase_type' => $price['purchase_type'],
                        'billing_interval' => $price['billing_interval'],
                    ],
                    [
                        'price' => $price['price'],
                        'currency' => 'IDR',
                        'duration_days' => $price['duration_days'],
                        'is_active' => true,
                    ],
                );
            }

            foreach ($planData['features'] as $key => $value) {
                $plan->features()->updateOrCreate(
                    ['feature_key' => $key],
                    ['value' => $value],
                );
            }
        }
    }
}
