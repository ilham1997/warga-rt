<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('residents', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('household_id')->constrained()->cascadeOnDelete();
            $table->text('nik');
            $table->string('nik_hash', 64);
            $table->string('nik_last4', 4);
            $table->string('full_name');
            $table->char('gender', 1);
            $table->string('birth_place')->nullable();
            $table->date('birth_date')->nullable();
            $table->string('relationship', 40);
            $table->boolean('is_head_of_family')->default(false);
            $table->string('marital_status', 30)->nullable();
            $table->string('religion', 30)->nullable();
            $table->string('citizenship', 30)->default('WNI');
            $table->string('education', 50)->nullable();
            $table->string('occupation', 100)->nullable();
            $table->string('father_name')->nullable();
            $table->string('mother_name')->nullable();
            $table->string('life_status', 20)->default('alive');
            $table->string('domicile_status', 30)->default('tetap');
            $table->string('housing_status', 30)->nullable();
            $table->string('phone', 30)->nullable();
            $table->date('moved_in_at')->nullable();
            $table->string('status', 30)->default('active');
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->unique(['tenant_id', 'nik_hash']);
            $table->index(['tenant_id', 'nik_last4']);
            $table->index(['tenant_id', 'household_id']);
            $table->index(['tenant_id', 'status']);
            $table->index(['tenant_id', 'full_name']);
            $table->index(['tenant_id', 'is_head_of_family']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('residents');
    }
};
