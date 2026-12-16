<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('contribution_bills', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('contribution_type_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('household_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('resident_id')->nullable()->constrained()->nullOnDelete();
            $table->string('period', 7);
            $table->decimal('amount', 14, 2);
            $table->decimal('adjustment', 14, 2)->default(0);
            $table->string('status', 20)->default('unpaid');
            $table->date('due_date');
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->index(['tenant_id', 'contribution_type_id', 'period']);
            $table->index(['tenant_id', 'household_id', 'period']);
            $table->index(['tenant_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('contribution_bills');
    }
};
