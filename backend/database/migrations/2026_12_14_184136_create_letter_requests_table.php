<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('letter_requests', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('household_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('resident_id')->constrained()->cascadeOnDelete();
            $table->string('letter_number', 80);
            $table->string('letter_type', 40);
            $table->string('recipient')->nullable();
            $table->text('purpose');
            $table->json('details')->nullable();
            $table->date('letter_date');
            $table->string('status', 20)->default('generated');
            $table->foreignUlid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->unique(['tenant_id', 'letter_number']);
            $table->index(['tenant_id', 'letter_date']);
            $table->index(['tenant_id', 'resident_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('letter_requests');
    }
};
