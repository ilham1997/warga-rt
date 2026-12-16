<?php

namespace App\Services;

use App\Enums\BillingInterval;
use App\Enums\OrderStatus;
use App\Enums\PlatformPaymentStatus;
use App\Enums\PurchaseType;
use App\Enums\SubscriptionStatus;
use App\Models\Entitlement;
use App\Models\License;
use App\Models\Order;
use App\Models\OrderPayment;
use App\Models\Plan;
use App\Models\PlanPrice;
use App\Models\Subscription;
use App\Models\Tenant;
use App\Models\TenantUser;
use App\Models\User;
use App\Support\RegionResolver;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class TenantProvisioningService
{
    public function __construct(
        private readonly EntitlementService $entitlements,
        private readonly RegionResolver $regions,
    ) {}

    /**
     * @param  array<string, mixed>  $data
     * @return array{tenant: Tenant, user: User, membership: TenantUser, order: Order|null}
     */
    public function register(array $data): array
    {
        return DB::transaction(function () use ($data): array {
            $plan = Plan::query()
                ->where('code', $data['plan_code'])
                ->where('is_active', true)
                ->with(['prices', 'features'])
                ->firstOrFail();

            $purchaseType = PurchaseType::from($data['purchase_type']);
            $billingInterval = ! empty($data['billing_interval']) ? BillingInterval::from($data['billing_interval']) : null;
            $price = $this->resolvePrice($plan, $purchaseType, $billingInterval);
            $region = $this->regions->resolve(
                $data['province_code'],
                $data['regency_code'],
                $data['district_code'],
                $data['village_code'],
            );

            $tenant = Tenant::create([
                'name' => $data['tenant_name'],
                'slug' => $this->uniqueSlug($data['tenant_name'], $data['rt_number'], $data['rw_number']),
                'rt_number' => $data['rt_number'],
                'rw_number' => $data['rw_number'],
                'province' => $region['province'],
                'province_code' => $region['province_code'],
                'city' => $region['city'],
                'regency_code' => $region['regency_code'],
                'district' => $region['district'],
                'district_code' => $region['district_code'],
                'village' => $region['village'],
                'village_code' => $region['village_code'],
                'postal_code' => $data['postal_code'] ?? null,
                'secretariat_address' => $data['secretariat_address'] ?? null,
                'head_name' => $data['head_name'] ?? null,
                'contact_phone' => $data['contact_phone'] ?? null,
                'status' => $purchaseType === PurchaseType::Trial ? 'trial' : 'pending_payment',
                'trial_ends_at' => $purchaseType === PurchaseType::Trial ? now()->addDays(14) : null,
            ]);

            $user = User::create([
                'name' => $data['owner_name'],
                'email' => $data['email'],
                'password' => $data['password'],
            ]);

            $membership = TenantUser::create([
                'tenant_id' => $tenant->id,
                'user_id' => $user->id,
                'role' => 'owner',
                'status' => 'active',
                'social_access' => true,
                'joined_at' => now(),
            ]);

            $order = null;

            if ($purchaseType === PurchaseType::Trial) {
                $this->createSubscription($tenant, $plan, now()->addDays(14), null);
            } else {
                $order = $this->createPaidOrder($tenant, $plan, $price, $purchaseType);
            }

            $this->seedDefaultContributionTypes($tenant);

            return [
                'tenant' => $tenant->refresh(),
                'user' => $user,
                'membership' => $membership,
                'order' => $order,
            ];
        });
    }

    public function purchasePlan(Tenant $tenant, PlanPrice $price, ?User $actor = null): Order
    {
        if ($price->purchase_type === PurchaseType::Trial) {
            throw ValidationException::withMessages([
                'plan_price_id' => 'Paket uji coba hanya tersedia saat pendaftaran awal tenant.',
            ]);
        }

        $discount = $this->proratedCredit($tenant, $price);

        $order = DB::transaction(function () use ($tenant, $price, $discount): Order {
            $total = max(0, round((float) $price->price - $discount, 2));

            $order = Order::create([
                'tenant_id' => $tenant->id,
                'order_number' => $this->generateOrderNumber(),
                'subtotal' => $price->price,
                'discount' => $discount,
                'total' => $total,
                'status' => OrderStatus::Pending,
                'ordered_at' => now(),
            ]);

            $order->items()->create([
                'plan_price_id' => $price->id,
                'quantity' => 1,
                'unit_price' => $price->price,
                'total_price' => $price->price,
            ]);

            return $order;
        });

        return $order->load(['items.planPrice.plan', 'platformPayments']);
    }

    private function proratedCredit(Tenant $tenant, PlanPrice $price): float
    {
        if ($price->purchase_type !== PurchaseType::Subscription) {
            return 0.0;
        }

        $source = $this->entitlements->activeSource($tenant);

        if ($source === null || $source['type'] !== 'subscription' || $source['plan']->id === $price->plan_id) {
            return 0.0;
        }

        $subscription = $source['subscription'];

        if ($subscription?->ends_at === null || $subscription->ends_at->isPast()) {
            return 0.0;
        }

        $monthlyPrice = $source['plan']->prices()
            ->where('purchase_type', PurchaseType::Subscription)
            ->where('is_active', true)
            ->orderBy('price')
            ->first();

        if ($monthlyPrice === null) {
            return 0.0;
        }

        $totalDays = max(1, (int) $subscription->starts_at->diffInDays($subscription->ends_at, true));
        $remainingDays = min($totalDays, max(0, (int) now()->diffInDays($subscription->ends_at, false)));
        $credit = round((float) $monthlyPrice->price * ($remainingDays / $totalDays), 2);

        return min($credit, (float) $price->price);
    }

    public function activateOrder(Order $order, ?User $actor = null): void
    {
        $order->loadMissing(['items.planPrice.plan.features', 'tenant']);

        if ($order->status === OrderStatus::Paid) {
            return;
        }

        $price = $order->items->first()?->planPrice;

        if ($price === null) {
            throw ValidationException::withMessages([
                'order' => 'Order tidak memiliki paket yang valid.',
            ]);
        }

        DB::transaction(function () use ($order): void {
            $locked = Order::query()
                ->with(['items.planPrice.plan.features', 'tenant'])
                ->lockForUpdate()
                ->findOrFail($order->id);

            if ($locked->status === OrderStatus::Paid) {
                return;
            }

            if ($locked->status === OrderStatus::Cancelled) {
                throw ValidationException::withMessages([
                    'order' => 'Order yang dibatalkan tidak dapat diaktifkan.',
                ]);
            }

            $price = $locked->items->first()?->planPrice;

            if ($price === null) {
                throw ValidationException::withMessages([
                    'order' => 'Order tidak memiliki paket yang valid.',
                ]);
            }

            $pendingPayment = OrderPayment::query()
                ->where('order_id', $locked->id)
                ->where('status', PlatformPaymentStatus::Pending)
                ->latest()
                ->first();

            if ($pendingPayment !== null) {
                $pendingPayment->update([
                    'status' => PlatformPaymentStatus::Paid,
                    'paid_at' => now(),
                ]);
            } elseif (! OrderPayment::query()->where('order_id', $locked->id)->where('status', PlatformPaymentStatus::Paid)->exists()) {
                OrderPayment::firstOrCreate(
                    [
                        'order_id' => $locked->id,
                        'provider' => 'manual',
                        'provider_reference' => 'MANUAL-'.$locked->order_number,
                    ],
                    [
                        'amount' => $locked->total,
                        'status' => PlatformPaymentStatus::Paid,
                        'paid_at' => now(),
                    ],
                );
            }

            $locked->update(['status' => OrderStatus::Paid]);

            $tenant = $locked->tenant;
            $plan = $price->plan;
            $purchaseType = $price->purchase_type;

            $tenant->update(['status' => 'active', 'trial_ends_at' => null]);

            if ($purchaseType === PurchaseType::Lifetime) {
                License::create([
                    'tenant_id' => $tenant->id,
                    'plan_id' => $plan->id,
                    'license_key' => $this->generateLicenseKey(),
                    'status' => 'active',
                    'issued_at' => now(),
                    'expires_at' => null,
                ]);
            } else {
                $startsAt = now();
                $endsAt = $startsAt->copy()->addDays($this->durationDays($price));

                $existing = Subscription::query()
                    ->where('tenant_id', $tenant->id)
                    ->where('plan_id', $plan->id)
                    ->where('status', SubscriptionStatus::Active)
                    ->latest('ends_at')
                    ->first();

                if ($existing !== null && $existing->ends_at->isFuture()) {
                    $existing->update([
                        'plan_price_id' => $price->id,
                        'ends_at' => $existing->ends_at->copy()->addDays($this->durationDays($price)),
                        'grace_ends_at' => $existing->ends_at->copy()->addDays($this->durationDays($price))->addDays(7),
                    ]);
                } else {
                    Subscription::query()
                        ->where('tenant_id', $tenant->id)
                        ->where('status', SubscriptionStatus::Active)
                        ->update(['status' => SubscriptionStatus::Expired]);

                    Subscription::create([
                        'tenant_id' => $tenant->id,
                        'plan_id' => $plan->id,
                        'plan_price_id' => $price->id,
                        'status' => SubscriptionStatus::Active,
                        'starts_at' => $startsAt,
                        'ends_at' => $endsAt,
                        'grace_ends_at' => $endsAt->copy()->addDays(7),
                    ]);
                }
            }

            $this->snapshotEntitlements($tenant);
        });

        $order->refresh();
    }

    public function snapshotEntitlements(Tenant $tenant): void
    {
        $overview = $this->entitlements->overview($tenant);
        $plan = $overview['plan'];

        if ($plan === null) {
            return;
        }

        Entitlement::query()->where('tenant_id', $tenant->id)->delete();

        foreach ($plan->features as $feature) {
            Entitlement::create([
                'tenant_id' => $tenant->id,
                'subscription_id' => $overview['subscription']?->id,
                'license_id' => $overview['license']?->id,
                'feature_key' => $feature->feature_key,
                'value' => $feature->value,
                'starts_at' => $overview['starts_at'] ?? now(),
                'ends_at' => $overview['ends_at'],
            ]);
        }
    }

    private function resolvePrice(Plan $plan, PurchaseType $purchaseType, ?BillingInterval $billingInterval = null): ?PlanPrice
    {
        if ($purchaseType === PurchaseType::Trial) {
            return null;
        }

        $price = $plan->prices->first(function (PlanPrice $price) use ($purchaseType, $billingInterval): bool {
            if ($price->purchase_type !== $purchaseType || ! $price->is_active) {
                return false;
            }

            if ($purchaseType === PurchaseType::Subscription) {
                return $price->billing_interval === ($billingInterval ?? BillingInterval::Monthly);
            }

            return true;
        });

        if ($price === null) {
            if ($purchaseType === PurchaseType::Subscription && $billingInterval !== null) {
                throw ValidationException::withMessages([
                    'billing_interval' => 'Periode langganan yang dipilih tidak tersedia untuk paket ini.',
                ]);
            }

            throw ValidationException::withMessages([
                'plan_code' => 'Paket yang dipilih tidak menyediakan model pembelian tersebut.',
            ]);
        }

        return $price;
    }

    private function createPaidOrder(Tenant $tenant, Plan $plan, ?PlanPrice $price, PurchaseType $purchaseType): Order
    {
        if ($price === null) {
            throw ValidationException::withMessages([
                'plan_code' => 'Harga paket tidak ditemukan.',
            ]);
        }

        $order = Order::create([
            'tenant_id' => $tenant->id,
            'order_number' => $this->generateOrderNumber(),
            'subtotal' => $price->price,
            'discount' => 0,
            'total' => $price->price,
            'status' => OrderStatus::Pending,
            'ordered_at' => now(),
        ]);

        $order->items()->create([
            'plan_price_id' => $price->id,
            'quantity' => 1,
            'unit_price' => $price->price,
            'total_price' => $price->price,
        ]);

        return $order->load('items.planPrice.plan.features', 'tenant');
    }

    private function createSubscription(Tenant $tenant, Plan $plan, Carbon $endsAt, ?Carbon $startsAt): Subscription
    {
        $subscription = Subscription::create([
            'tenant_id' => $tenant->id,
            'plan_id' => $plan->id,
            'status' => SubscriptionStatus::Active,
            'starts_at' => $startsAt ?? now(),
            'ends_at' => $endsAt,
            'grace_ends_at' => $endsAt,
        ]);

        $this->snapshotEntitlements($tenant);

        return $subscription;
    }

    private function durationDays(PlanPrice $price): int
    {
        if ($price->duration_days !== null) {
            return $price->duration_days;
        }

        return match ($price->billing_interval) {
            BillingInterval::Yearly => 365,
            BillingInterval::Monthly => 30,
            default => 3650,
        };
    }

    private function seedDefaultContributionTypes(Tenant $tenant): void
    {
        $tenant->contributionTypes()->createMany([
            [
                'name' => 'Kebersihan & Keamanan',
                'description' => 'Iuran rutin pengangkutan sampah dan ronda malam.',
                'default_amount' => 50000,
                'billing_unit' => 'household',
                'frequency' => 'monthly',
                'due_day' => 10,
                'is_active' => true,
            ],
            [
                'name' => 'Kas Operasional RT',
                'description' => 'Kebutuhan administrasi surat pengantar dan kegiatan rapat warga.',
                'default_amount' => 25000,
                'billing_unit' => 'household',
                'frequency' => 'monthly',
                'due_day' => 10,
                'is_active' => true,
            ],
        ]);
    }

    private function uniqueSlug(string $name, string $rt, string $rw): string
    {
        $base = Str::slug($name.' rt '.$rt.' rw '.$rw);
        $slug = $base;
        $counter = 1;

        while (Tenant::query()->where('slug', $slug)->exists()) {
            $slug = $base.'-'.$counter;
            $counter++;
        }

        return $slug;
    }

    private function generateOrderNumber(): string
    {
        do {
            $number = 'ORD-'.now()->format('Ymd').'-'.strtoupper(Str::random(6));
        } while (Order::query()->where('order_number', $number)->exists());

        return $number;
    }

    private function generateLicenseKey(): string
    {
        do {
            $key = 'WRT-'.strtoupper(Str::random(4)).'-'.strtoupper(Str::random(4)).'-'.strtoupper(Str::random(4));
        } while (License::query()->where('license_key', $key)->exists());

        return $key;
    }
}
