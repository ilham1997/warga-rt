<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tenant_users', function (Blueprint $table) {
            $table->foreignUlid('resident_id')->nullable()->after('user_id')->constrained('residents')->nullOnDelete();
            $table->unique(['tenant_id', 'resident_id']);
        });
    }

    public function down(): void
    {
        Schema::table('tenant_users', function (Blueprint $table) {
            $table->dropUnique(['tenant_id', 'resident_id']);
            $table->dropConstrainedForeignId('resident_id');
        });
    }
};
