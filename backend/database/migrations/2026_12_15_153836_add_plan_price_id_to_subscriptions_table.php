<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('subscriptions', function (Blueprint $table) {
            $table->foreignUlid('plan_price_id')->nullable()->after('plan_id')->constrained('plan_prices')->nullOnDelete();
        });

        DB::table('subscriptions')
            ->whereNull('plan_price_id')
            ->orderBy('id')
            ->chunkById(100, function ($subscriptions): void {
                foreach ($subscriptions as $subscription) {
                    $priceId = DB::table('orders')
                        ->join('order_items', 'orders.id', '=', 'order_items.order_id')
                        ->join('plan_prices', 'plan_prices.id', '=', 'order_items.plan_price_id')
                        ->where('orders.tenant_id', $subscription->tenant_id)
                        ->where('orders.status', 'paid')
                        ->where('plan_prices.plan_id', $subscription->plan_id)
                        ->orderByDesc('orders.ordered_at')
                        ->value('plan_prices.id');

                    if ($priceId !== null) {
                        DB::table('subscriptions')
                            ->where('id', $subscription->id)
                            ->update(['plan_price_id' => $priceId]);
                    }
                }
            });
    }

    public function down(): void
    {
        Schema::table('subscriptions', function (Blueprint $table) {
            $table->dropConstrainedForeignId('plan_price_id');
        });
    }
};
