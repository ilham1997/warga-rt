<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('letter_requests', function (Blueprint $table) {
            $table->foreignUlid('letter_template_id')->nullable()->after('resident_id')->constrained('letter_templates')->nullOnDelete();
            $table->longText('rendered_html')->nullable()->after('details');
            $table->string('verification_token', 64)->nullable()->unique()->after('status');
            $table->timestamp('signed_at')->nullable()->after('verification_token');
            $table->foreignUlid('signed_by')->nullable()->after('signed_at')->constrained('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('letter_requests', function (Blueprint $table) {
            $table->dropConstrainedForeignId('signed_by');
            $table->dropColumn(['signed_at', 'verification_token', 'rendered_html']);
            $table->dropConstrainedForeignId('letter_template_id');
        });
    }
};
