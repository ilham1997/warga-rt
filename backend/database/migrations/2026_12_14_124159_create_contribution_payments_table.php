<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('contribution_payments', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('bill_id')->constrained('contribution_bills')->cascadeOnDelete();
            $table->foreignUlid('received_by')->nullable()->constrained('users')->nullOnDelete();
            $table->decimal('amount', 14, 2);
            $table->dateTime('paid_at');
            $table->string('method', 20)->default('cash');
            $table->string('reference')->nullable();
            $table->string('status', 20)->default('valid');
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->index(['tenant_id', 'bill_id', 'paid_at']);
            $table->index(['tenant_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('contribution_payments');
    }
};
