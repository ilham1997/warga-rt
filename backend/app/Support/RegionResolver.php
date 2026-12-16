<?php

namespace App\Support;

use App\Models\District;
use App\Models\Province;
use App\Models\Regency;
use App\Models\Village;
use Illuminate\Validation\ValidationException;

class RegionResolver
{
    /**
     * @return array{
     *     province_code: string,
     *     regency_code: string,
     *     district_code: string,
     *     village_code: string,
     *     province: string,
     *     city: string,
     *     district: string,
     *     village: string
     * }
     */
    public function resolve(string $provinceCode, string $regencyCode, string $districtCode, string $villageCode): array
    {
        $province = Province::query()->whereKey($provinceCode)->first();
        $regency = Regency::query()
            ->whereKey($regencyCode)
            ->where('province_code', $provinceCode)
            ->first();
        $district = District::query()
            ->whereKey($districtCode)
            ->where('regency_code', $regencyCode)
            ->first();
        $village = Village::query()
            ->whereKey($villageCode)
            ->where('district_code', $districtCode)
            ->first();

        if ($province === null || $regency === null || $district === null || $village === null) {
            throw ValidationException::withMessages([
                'village_code' => 'Data wilayah tidak valid atau tidak sesuai dengan hierarki Kemendagri.',
            ]);
        }

        return [
            'province_code' => $province->code,
            'regency_code' => $regency->code,
            'district_code' => $district->code,
            'village_code' => $village->code,
            'province' => $province->name,
            'city' => $regency->name,
            'district' => $district->name,
            'village' => $village->name,
        ];
    }
}
