<?php

namespace Tests\Feature;

use App\Models\Plan;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class PlatformPlanTest extends TestCase
{
    use RefreshDatabase;

    public function test_platform_admin_can_create_update_and_deactivate_plan(): void
    {
        $platform = User::create([
            'name' => 'Superadmin Uji',
            'email' => 'platform-plan-'.uniqid().'@example.test',
            'password' => 'password',
            'is_platform_admin' => true,
        ]);
        $platform->forceFill(['two_factor_secret' => 'TESTSECRET', 'two_factor_confirmed_at' => now()])->save();

        $code = 'paket-uji-'.Str::lower(Str::random(6));

        $created = $this->actingAs($platform, 'sanctum')
            ->postJson('/api/v1/platform/plans', [
                'name' => 'Paket Uji',
                'code' => $code,
                'description' => 'Paket baru.',
                'is_active' => true,
                'prices' => [
                    [
                        'purchase_type' => 'subscription',
                        'billing_interval' => 'monthly',
                        'price' => 75000,
                        'currency' => 'IDR',
                        'duration_days' => 30,
                        'is_active' => true,
                    ],
                ],
                'features' => [
                    ['feature_key' => 'max_households', 'value' => '300'],
                    ['feature_key' => 'data_export', 'value' => 'true'],
                ],
            ])
            ->assertCreated()
            ->json('plan');

        $this->assertSame($code, $created['code']);
        $this->assertEquals(75000, $created['prices'][0]['price']);
        $this->assertSame('300', $created['features']['max_households']);

        $updated = $this->actingAs($platform, 'sanctum')
            ->putJson('/api/v1/platform/plans/'.$created['id'], [
                'name' => 'Paket Uji Diperbarui',
                'code' => $code,
                'description' => 'Paket diperbarui.',
                'is_active' => true,
                'prices' => [
                    [
                        'purchase_type' => 'subscription',
                        'billing_interval' => 'monthly',
                        'price' => 85000,
                        'currency' => 'IDR',
                        'duration_days' => 30,
                        'is_active' => true,
                    ],
                    [
                        'purchase_type' => 'lifetime',
                        'billing_interval' => 'one_time',
                        'price' => 1500000,
                        'currency' => 'IDR',
                        'is_active' => true,
                    ],
                ],
                'features' => [
                    ['feature_key' => 'max_households', 'value' => '500'],
                    ['feature_key' => 'data_export', 'value' => 'true'],
                    ['feature_key' => 'advanced_reports', 'value' => 'true'],
                ],
            ])
            ->assertOk()
            ->json('plan');

        $this->assertSame(2, count($updated['prices']));
        $this->assertSame('500', $updated['features']['max_households']);

        $this->actingAs($platform, 'sanctum')
            ->deleteJson('/api/v1/platform/plans/'.$created['id'])
            ->assertOk();

        $this->assertFalse(Plan::query()->find($created['id'])->is_active);

        $publicCodes = collect($this->getJson('/api/v1/plans')->json('data'))->pluck('code');
        $this->assertFalse($publicCodes->contains($code));
    }
}
