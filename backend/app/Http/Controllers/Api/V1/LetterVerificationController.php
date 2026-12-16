<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\LetterRequest;
use Illuminate\Http\JsonResponse;

class LetterVerificationController extends Controller
{
    public function show(string $token): JsonResponse
    {
        $letter = LetterRequest::query()
            ->with(['tenant', 'resident', 'household', 'signer'])
            ->where('verification_token', $token)
            ->firstOrFail();

        $signer = $letter->signer?->name ?? $letter->tenant?->head_name;

        return response()->json([
            'valid' => $letter->status === 'generated' && $letter->signed_at !== null,
            'letter' => [
                'letter_number' => $letter->letter_number,
                'letter_type' => $letter->letter_type,
                'type_label' => $letter->typeLabel(),
                'letter_date' => $letter->letter_date?->toDateString(),
                'signed_at' => $letter->signed_at?->toIso8601String(),
                'signed_by' => $signer,
                'resident_name' => $letter->resident?->full_name,
                'purpose' => $letter->purpose,
                'tenant' => $letter->tenant ? [
                    'name' => $letter->tenant->name,
                    'village' => $letter->tenant->village,
                    'district' => $letter->tenant->district,
                    'city' => $letter->tenant->city,
                    'province' => $letter->tenant->province,
                    'rt_number' => $letter->tenant->rt_number,
                    'rw_number' => $letter->tenant->rw_number,
                ] : null,
            ],
        ]);
    }
}
