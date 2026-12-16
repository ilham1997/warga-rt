<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            $table->timestamp('privacy_legal_reviewed_at')->nullable()->after('trial_ends_at');
            $table->string('privacy_dpa_reference', 120)->nullable()->after('privacy_legal_reviewed_at');
            $table->text('privacy_review_notes')->nullable()->after('privacy_dpa_reference');
        });
    }

    public function down(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            $table->dropColumn(['privacy_legal_reviewed_at', 'privacy_dpa_reference', 'privacy_review_notes']);
        });
    }
};
