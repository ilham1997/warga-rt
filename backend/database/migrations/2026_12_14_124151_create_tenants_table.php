<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tenants', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->string('name');
            $table->string('slug')->unique();
            $table->string('rt_number', 10);
            $table->string('rw_number', 10);
            $table->string('village');
            $table->string('district');
            $table->string('city');
            $table->string('province');
            $table->string('postal_code', 10)->nullable();
            $table->text('secretariat_address')->nullable();
            $table->string('head_name')->nullable();
            $table->string('contact_phone', 30)->nullable();
            $table->string('logo_path')->nullable();
            $table->string('status', 30)->default('trial')->index();
            $table->timestamp('trial_ends_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tenants');
    }
};
