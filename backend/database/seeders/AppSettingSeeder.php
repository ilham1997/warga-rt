<?php

namespace Database\Seeders;

use App\Models\AppSetting;
use Illuminate\Database\Seeder;

class AppSettingSeeder extends Seeder
{
    public function run(): void
    {
        AppSetting::put('app_name', AppSetting::get('app_name', 'WargaRT'));
        AppSetting::put(
            'app_description',
            AppSetting::get(
                'app_description',
                'Aplikasi pendataan warga, Kartu Keluarga, iuran, dan data sosial untuk pengurus RT.',
            ),
        );
    }
}
