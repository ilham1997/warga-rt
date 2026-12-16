<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class RegionSeeder extends Seeder
{
    public function run(): void
    {
        $this->seedProvinces();
        $this->seedRegencies();
        $this->seedDistricts();
        $this->seedVillages();
    }

    private function seedProvinces(): void
    {
        $this->seedFile('provinces.csv', 'regions_provinces', function (array $row): ?array {
            return [
                'code' => $row['id'],
                'name' => $row['name'],
            ];
        }, ['code', 'name']);
    }

    private function seedRegencies(): void
    {
        $this->seedFile('regencies.csv', 'regions_regencies', function (array $row): ?array {
            return [
                'code' => $row['id'],
                'province_code' => $row['province_id'],
                'name' => $row['name'],
            ];
        }, ['code', 'province_code', 'name']);
    }

    private function seedDistricts(): void
    {
        $this->seedFile('districts.csv', 'regions_districts', function (array $row): ?array {
            return [
                'code' => $row['id'],
                'regency_code' => $row['regency_id'],
                'name' => $row['name'],
            ];
        }, ['code', 'regency_code', 'name']);
    }

    private function seedVillages(): void
    {
        $this->seedFile('villages.csv', 'regions_villages', function (array $row): ?array {
            return [
                'code' => $row['id'],
                'district_code' => $row['district_id'],
                'name' => $row['name'],
            ];
        }, ['code', 'district_code', 'name']);
    }

    /**
     * @param  callable(array<string, string>): (array<string, string>|null)  $map
     * @param  array<int, string>  $columns
     */
    private function seedFile(string $filename, string $table, callable $map, array $columns): void
    {
        $path = database_path('data/wilayah/'.$filename);

        if (! is_file($path)) {
            $this->command?->warn("Berkas wilayah tidak ditemukan: {$path}");

            return;
        }

        $handle = fopen($path, 'r');

        if ($handle === false) {
            $this->command?->error("Berkas wilayah tidak dapat dibaca: {$path}");

            return;
        }

        $headers = fgetcsv($handle);

        if ($headers === false) {
            fclose($handle);

            return;
        }

        $headers[0] = preg_replace('/^\xEF\xBB\xBF/', '', (string) $headers[0]);
        $headerMap = array_flip($headers);

        DB::table($table)->truncate();

        $buffer = [];
        $count = 0;

        while (($row = fgetcsv($handle)) !== false) {
            if ($row === [null] || $row === []) {
                continue;
            }

            $assoc = [];

            foreach ($headerMap as $name => $index) {
                $assoc[$name] = trim((string) ($row[$index] ?? ''));
            }

            $mapped = $map($assoc);

            if ($mapped === null) {
                continue;
            }

            $buffer[] = $mapped;
            $count++;

            if (count($buffer) >= 1000) {
                DB::table($table)->insertOrIgnore($buffer);
                $buffer = [];
            }
        }

        fclose($handle);

        if ($buffer !== []) {
            DB::table($table)->insertOrIgnore($buffer);
        }

        $this->command?->info("Wilayah {$table}: {$count} baris.");
    }
}
