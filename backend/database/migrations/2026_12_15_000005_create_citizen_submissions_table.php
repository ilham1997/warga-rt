<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('citizen_submissions', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('household_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignUlid('resident_id')->nullable()->constrained()->nullOnDelete();
            $table->string('type', 30);
            $table->string('subject');
            $table->text('message');
            $table->string('status', 20)->default('new');
            $table->string('priority', 20)->default('normal');
            $table->text('response')->nullable();
            $table->foreignUlid('handled_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('handled_at')->nullable();
            $table->timestamps();

            $table->index(['tenant_id', 'type', 'status']);
            $table->index(['tenant_id', 'priority']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('citizen_submissions');
    }
};
