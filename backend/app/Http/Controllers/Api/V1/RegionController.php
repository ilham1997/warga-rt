<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\District;
use App\Models\Province;
use App\Models\Regency;
use App\Models\Village;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class RegionController extends Controller
{
    public function provinces(): JsonResponse
    {
        return response()->json([
            'data' => Province::query()
                ->orderBy('name')
                ->get(['code', 'name'])
                ->toArray(),
        ]);
    }

    public function regencies(Request $request): JsonResponse
    {
        $data = $request->validate([
            'province_code' => ['required', 'string', Rule::exists('regions_provinces', 'code')],
        ]);

        return response()->json([
            'data' => Regency::query()
                ->where('province_code', $data['province_code'])
                ->orderBy('name')
                ->get(['code', 'name'])
                ->toArray(),
        ]);
    }

    public function districts(Request $request): JsonResponse
    {
        $data = $request->validate([
            'regency_code' => ['required', 'string', Rule::exists('regions_regencies', 'code')],
        ]);

        return response()->json([
            'data' => District::query()
                ->where('regency_code', $data['regency_code'])
                ->orderBy('name')
                ->get(['code', 'name'])
                ->toArray(),
        ]);
    }

    public function villages(Request $request): JsonResponse
    {
        $data = $request->validate([
            'district_code' => ['required', 'string', Rule::exists('regions_districts', 'code')],
        ]);

        return response()->json([
            'data' => Village::query()
                ->where('district_code', $data['district_code'])
                ->orderBy('name')
                ->get(['code', 'name'])
                ->toArray(),
        ]);
    }
}
