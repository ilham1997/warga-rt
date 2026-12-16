<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('resident_status_histories', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('resident_id')->constrained()->cascadeOnDelete();
            $table->string('status', 30);
            $table->date('effective_date');
            $table->string('reason')->nullable();
            $table->foreignUlid('recorded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index(['tenant_id', 'resident_id', 'effective_date'], 'rsh_tenant_resident_effective_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('resident_status_histories');
    }
};
