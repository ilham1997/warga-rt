<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\CitizenSubmissionResource;
use App\Models\CitizenSubmission;
use App\Support\AuditService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Validation\Rule;

class CitizenSubmissionController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $query = CitizenSubmission::query()
            ->with(['resident', 'household.headOfFamily', 'handler'])
            ->when($request->filled('type'), fn ($builder) => $builder->where('type', $request->string('type')->toString()))
            ->when($request->filled('status'), fn ($builder) => $builder->where('status', $request->string('status')->toString()))
            ->when($request->filled('priority'), fn ($builder) => $builder->where('priority', $request->string('priority')->toString()))
            ->when($request->filled('q'), function ($builder) use ($request): void {
                $search = '%'.$request->string('q')->toString().'%';
                $builder->where(function ($query) use ($search): void {
                    $query->where('subject', 'like', $search)
                        ->orWhere('message', 'like', $search)
                        ->orWhereHas('resident', fn ($residentQuery) => $residentQuery->where('full_name', 'like', $search));
                });
            })
            ->orderByRaw("FIELD(priority, 'urgent', 'normal')")
            ->latest();

        return CitizenSubmissionResource::collection($query->paginate($request->integer('per_page', 15))->withQueryString());
    }

    public function update(Request $request, CitizenSubmission $citizenSubmission): JsonResponse
    {
        $data = $request->validate([
            'status' => ['required', Rule::in(array_keys(CitizenSubmission::STATUSES))],
            'response' => ['nullable', 'string', 'max:3000'],
        ]);

        $citizenSubmission->update([
            'status' => $data['status'],
            'response' => $data['response'] ?? $citizenSubmission->response,
            'handled_by' => $request->user()->id,
            'handled_at' => in_array($data['status'], ['resolved', 'closed'], true) ? now() : $citizenSubmission->handled_at,
        ]);

        AuditService::forModel('citizen_submission.updated', $citizenSubmission, [
            'status' => $citizenSubmission->status,
        ]);

        return response()->json([
            'submission' => new CitizenSubmissionResource($citizenSubmission->fresh()->load(['resident', 'household.headOfFamily', 'handler'])),
            'message' => 'Tindak lanjut pengaduan diperbarui.',
        ]);
    }
}
