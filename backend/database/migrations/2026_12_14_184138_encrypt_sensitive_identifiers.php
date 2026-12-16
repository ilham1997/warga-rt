<?php

use App\Support\SensitiveData;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('residents', 'nik_hash')) {
            Schema::table('residents', function (Blueprint $table) {
                $table->string('nik_hash', 64)->nullable()->after('nik');
                $table->string('nik_last4', 4)->nullable()->after('nik_hash');
                $table->dropUnique(['tenant_id', 'nik']);
            });

            Schema::table('households', function (Blueprint $table) {
                $table->string('kk_hash', 64)->nullable()->after('kk_number');
                $table->string('kk_last4', 4)->nullable()->after('kk_hash');
                $table->dropUnique(['tenant_id', 'kk_number']);
            });

            Schema::table('residents', function (Blueprint $table) {
                $table->text('nik')->change();
            });

            Schema::table('households', function (Blueprint $table) {
                $table->text('kk_number')->change();
            });

            DB::table('residents')->select(['id', 'nik'])->orderBy('id')->chunkById(200, function ($residents): void {
                foreach ($residents as $resident) {
                    DB::table('residents')->where('id', $resident->id)->update([
                        'nik' => Crypt::encryptString((string) $resident->nik),
                        'nik_hash' => SensitiveData::hash((string) $resident->nik),
                        'nik_last4' => SensitiveData::last4((string) $resident->nik),
                    ]);
                }
            });

            DB::table('households')->select(['id', 'kk_number'])->orderBy('id')->chunkById(200, function ($households): void {
                foreach ($households as $household) {
                    DB::table('households')->where('id', $household->id)->update([
                        'kk_number' => Crypt::encryptString((string) $household->kk_number),
                        'kk_hash' => SensitiveData::hash((string) $household->kk_number),
                        'kk_last4' => SensitiveData::last4((string) $household->kk_number),
                    ]);
                }
            });

            Schema::table('residents', function (Blueprint $table) {
                $table->unique(['tenant_id', 'nik_hash']);
                $table->index(['tenant_id', 'nik_last4']);
            });

            Schema::table('households', function (Blueprint $table) {
                $table->unique(['tenant_id', 'kk_hash']);
                $table->index(['tenant_id', 'kk_last4']);
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('residents', 'nik_hash')) {
            Schema::table('residents', function (Blueprint $table) {
                $table->dropUnique(['tenant_id', 'nik_hash']);
                $table->dropIndex(['tenant_id', 'nik_last4']);
                $table->dropColumn(['nik_hash', 'nik_last4']);
            });

            Schema::table('households', function (Blueprint $table) {
                $table->dropUnique(['tenant_id', 'kk_hash']);
                $table->dropIndex(['tenant_id', 'kk_last4']);
                $table->dropColumn(['kk_hash', 'kk_last4']);
            });
        }
    }
};
