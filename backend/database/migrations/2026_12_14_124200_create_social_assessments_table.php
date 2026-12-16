<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('social_assessments', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('household_id')->nullable()->constrained()->cascadeOnDelete();
            $table->foreignUlid('resident_id')->nullable()->constrained()->cascadeOnDelete();
            $table->unsignedTinyInteger('decile')->nullable();
            $table->string('source');
            $table->date('assessed_at');
            $table->string('verification_status', 30)->default('unverified');
            $table->foreignUlid('recorded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->index(['tenant_id', 'household_id', 'assessed_at']);
            $table->index(['tenant_id', 'resident_id', 'assessed_at']);
            $table->index(['tenant_id', 'verification_status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('social_assessments');
    }
};
