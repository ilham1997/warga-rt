<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\OrderItem;
use App\Models\PlanPrice;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class SubscriptionActivationTest extends TestCase
{
    use RefreshDatabase, TenantFixtures;

    public function test_platform_mark_paid_is_idempotent_and_creates_single_subscription(): void
    {
        $plan = $this->createPlan('activation');
        $price = PlanPrice::create([
            'plan_id' => $plan->id,
            'purchase_type' => 'subscription',
            'billing_interval' => 'monthly',
            'price' => 99000,
            'currency' => 'IDR',
            'duration_days' => 30,
            'is_active' => true,
        ]);

        $tenant = Tenant::create([
            'name' => 'RT Aktivasi',
            'slug' => 'rt-aktivasi-'.Str::lower(Str::random(8)),
            'rt_number' => '03',
            'rw_number' => '04',
            'village' => 'Desa',
            'district' => 'Kecamatan',
            'city' => 'Kota',
            'province' => 'Provinsi',
            'status' => 'active',
        ]);

        $order = Order::create([
            'tenant_id' => $tenant->id,
            'order_number' => 'ORD-TEST-'.Str::upper(Str::random(8)),
            'subtotal' => 99000,
            'discount' => 0,
            'total' => 99000,
            'status' => 'pending',
            'ordered_at' => now(),
        ]);

        OrderItem::create([
            'order_id' => $order->id,
            'plan_price_id' => $price->id,
            'quantity' => 1,
            'unit_price' => 99000,
            'total_price' => 99000,
        ]);

        $platform = User::create([
            'name' => 'Superadmin Uji',
            'email' => 'platform-'.uniqid().'@example.test',
            'password' => 'password',
            'is_platform_admin' => true,
        ]);
        $platform->forceFill(['two_factor_secret' => 'TESTSECRET', 'two_factor_confirmed_at' => now()])->save();

        $this->actingAs($platform, 'sanctum')
            ->postJson('/api/v1/platform/orders/'.$order->id.'/mark-paid')
            ->assertOk();

        $this->actingAs($platform, 'sanctum')
            ->postJson('/api/v1/platform/orders/'.$order->id.'/mark-paid')
            ->assertOk()
            ->assertJsonPath('message', 'Order sudah berstatus dibayar. Tidak ada aktivasi ganda.');

        $this->assertDatabaseHas('orders', ['id' => $order->id, 'status' => 'paid']);
        $this->assertSame(1, $tenant->subscriptions()->count());
        $this->assertSame(1, $order->platformPayments()->count());
        $this->assertSame(1, $tenant->entitlements()->count() > 0 ? 1 : 0);
        $this->assertSame(1, $tenant->fresh()->status->value === 'active' ? 1 : 0);
    }
}
