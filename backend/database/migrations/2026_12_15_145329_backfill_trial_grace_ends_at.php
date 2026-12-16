<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('subscriptions')
            ->whereNull('grace_ends_at')
            ->whereNotNull('ends_at')
            ->update(['grace_ends_at' => DB::raw('ends_at')]);
    }

    public function down(): void
    {
        // Data backfill tidak dibalik.
    }
};
