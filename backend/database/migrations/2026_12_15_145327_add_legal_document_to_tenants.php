<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            $table->string('privacy_legal_document_path')->nullable()->after('privacy_review_notes');
            $table->string('privacy_legal_document_name')->nullable()->after('privacy_legal_document_path');
        });
    }

    public function down(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            $table->dropColumn(['privacy_legal_document_path', 'privacy_legal_document_name']);
        });
    }
};
