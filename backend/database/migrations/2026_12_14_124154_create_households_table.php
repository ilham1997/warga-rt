<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('households', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('tenant_id')->constrained()->cascadeOnDelete();
            $table->text('kk_number');
            $table->string('kk_hash', 64);
            $table->string('kk_last4', 4);
            $table->text('address');
            $table->string('rt_number', 10);
            $table->string('rw_number', 10);
            $table->string('village');
            $table->string('district');
            $table->string('city');
            $table->string('province');
            $table->string('postal_code', 10)->nullable();
            $table->date('kk_issued_at')->nullable();
            $table->string('status', 30)->default('active');
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->unique(['tenant_id', 'kk_hash']);
            $table->index(['tenant_id', 'kk_last4']);
            $table->index(['tenant_id', 'status']);
            $table->index(['tenant_id', 'rt_number', 'rw_number']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('households');
    }
};
