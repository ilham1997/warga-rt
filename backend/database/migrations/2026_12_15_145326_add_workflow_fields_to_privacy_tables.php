<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('privacy_requests', function (Blueprint $table) {
            $table->timestamp('due_at')->nullable()->after('resolved_at');
            $table->timestamp('identity_verified_at')->nullable()->after('due_at');
            $table->foreignUlid('identity_verified_by')->nullable()->after('identity_verified_at')->constrained('users')->nullOnDelete();
        });

        Schema::table('privacy_incidents', function (Blueprint $table) {
            $table->timestamp('notified_at')->nullable()->after('resolved_at');
        });
    }

    public function down(): void
    {
        Schema::table('privacy_requests', function (Blueprint $table) {
            $table->dropConstrainedForeignId('identity_verified_by');
            $table->dropColumn(['due_at', 'identity_verified_at']);
        });

        Schema::table('privacy_incidents', function (Blueprint $table) {
            $table->dropColumn('notified_at');
        });
    }
};
