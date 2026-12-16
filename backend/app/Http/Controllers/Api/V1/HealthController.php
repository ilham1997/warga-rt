<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Services\SystemHealthService;
use Illuminate\Http\JsonResponse;

class HealthController extends Controller
{
    public function __invoke(SystemHealthService $health): JsonResponse
    {
        $result = $health->check();

        return response()->json([
            'status' => $result['status'],
            'checked_at' => $result['checked_at'],
        ], $result['status'] === 'ok' ? 200 : 503);
    }

    public function detailed(SystemHealthService $health): JsonResponse
    {
        return response()->json(['data' => $health->check()]);
    }
}
