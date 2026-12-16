<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pkh_records', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('household_id')->nullable()->constrained()->cascadeOnDelete();
            $table->foreignUlid('resident_id')->nullable()->constrained()->cascadeOnDelete();
            $table->string('participation_status', 40)->default('unknown');
            $table->string('reference_number')->nullable();
            $table->date('start_date')->nullable();
            $table->date('end_date')->nullable();
            $table->string('source');
            $table->date('verified_at')->nullable();
            $table->string('verification_status', 30)->default('unverified');
            $table->foreignUlid('recorded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->index(['tenant_id', 'household_id', 'verified_at']);
            $table->index(['tenant_id', 'resident_id', 'verified_at']);
            $table->index(['tenant_id', 'participation_status']);
            $table->index(['tenant_id', 'verification_status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pkh_records');
    }
};
