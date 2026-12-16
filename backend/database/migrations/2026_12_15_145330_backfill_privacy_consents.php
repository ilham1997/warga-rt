<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        if (! DB::getSchemaBuilder()->hasTable('privacy_consents') || ! DB::getSchemaBuilder()->hasTable('tenant_users')) {
            return;
        }

        $version = (string) config('privacy.policy_version', '1.0');
        $now = now();

        $memberships = DB::table('tenant_users')
            ->join('users', 'users.id', '=', 'tenant_users.user_id')
            ->whereIn('tenant_users.role', ['owner', 'admin', 'treasurer', 'data_officer', 'viewer'])
            ->select('tenant_users.tenant_id', 'tenant_users.user_id', 'tenant_users.joined_at', 'users.created_at as user_created_at')
            ->orderBy('tenant_users.id')
            ->get();

        foreach ($memberships as $membership) {
            $exists = DB::table('privacy_consents')
                ->where('tenant_id', $membership->tenant_id)
                ->where('user_id', $membership->user_id)
                ->where('policy_version', $version)
                ->exists();

            if ($exists) {
                continue;
            }

            DB::table('privacy_consents')->insert([
                'id' => (string) Str::ulid(),
                'tenant_id' => $membership->tenant_id,
                'user_id' => $membership->user_id,
                'policy_version' => $version,
                'accepted_at' => $membership->joined_at ?? $membership->user_created_at ?? $now,
                'ip_address' => null,
                'user_agent' => 'Backfill persetujuan akun lama',
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }
    }

    public function down(): void
    {
        // Backfill tidak dibalik.
    }
};
