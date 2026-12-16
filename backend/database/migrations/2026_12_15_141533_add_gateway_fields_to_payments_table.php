<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->text('checkout_url')->nullable()->after('provider_reference');
            $table->string('proof_path')->nullable()->after('checkout_url');
            $table->json('gateway_payload')->nullable()->after('proof_path');
        });
    }

    public function down(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->dropColumn(['checkout_url', 'proof_path', 'gateway_payload']);
        });
    }
};
