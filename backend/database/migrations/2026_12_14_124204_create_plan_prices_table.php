<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('plan_prices', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('plan_id')->constrained()->cascadeOnDelete();
            $table->string('purchase_type', 20);
            $table->string('billing_interval', 20)->nullable();
            $table->decimal('price', 14, 2)->default(0);
            $table->string('currency', 3)->default('IDR');
            $table->integer('duration_days')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();

            $table->index(['plan_id', 'purchase_type']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('plan_prices');
    }
};
