<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\PlanResource;
use App\Models\Plan;
use Illuminate\Http\JsonResponse;

class PublicPlanController extends Controller
{
    public function index(): JsonResponse
    {
        $plans = Plan::query()
            ->where('is_active', true)
            ->with([
                'prices' => fn ($query) => $query->where('is_active', true),
                'features',
            ])
            ->orderBy('name')
            ->get();

        return response()->json(['data' => PlanResource::collection($plans)]);
    }
}
