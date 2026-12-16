<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\LetterApplicationResource;
use App\Models\LetterApplication;
use App\Services\LetterService;
use App\Support\AuditService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Validation\ValidationException;

class LetterApplicationController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $query = LetterApplication::query()
            ->with(['resident', 'household.headOfFamily', 'template', 'approver', 'letter'])
            ->when($request->filled('status'), fn ($builder) => $builder->where('status', $request->string('status')->toString()))
            ->when($request->filled('q'), function ($builder) use ($request): void {
                $search = '%'.$request->string('q')->toString().'%';
                $builder->where(function ($query) use ($search): void {
                    $query->where('purpose', 'like', $search)
                        ->orWhereHas('resident', fn ($residentQuery) => $residentQuery->where('full_name', 'like', $search));
                });
            })
            ->latest();

        return LetterApplicationResource::collection($query->paginate($request->integer('per_page', 15))->withQueryString());
    }

    public function approve(Request $request, LetterApplication $letterApplication, LetterService $letters): JsonResponse
    {
        if ($letterApplication->status !== 'pending') {
            throw ValidationException::withMessages(['status' => 'Pengajuan ini sudah diproses.']);
        }

        $letterApplication->load('resident.household', 'template');
        $template = $letterApplication->template;

        if ($template !== null && ! $template->is_active) {
            throw ValidationException::withMessages(['template' => 'Template yang dipilih sudah tidak aktif.']);
        }

        $letter = $letters->create($letterApplication->resident, [
            'letter_type' => $letterApplication->letter_type,
            'recipient' => $letterApplication->recipient,
            'purpose' => $letterApplication->purpose,
            'letter_date' => now()->toDateString(),
        ], $request->user(), $template);

        $letterApplication->update([
            'status' => 'approved',
            'admin_notes' => $request->input('admin_notes'),
            'approved_by' => $request->user()->id,
            'approved_at' => now(),
            'letter_request_id' => $letter->id,
        ]);

        AuditService::forModel('letter_application.approved', $letterApplication, [
            'letter_id' => $letter->id,
        ]);

        return response()->json([
            'application' => new LetterApplicationResource($letterApplication->fresh()->load(['resident', 'household.headOfFamily', 'template', 'approver', 'letter'])),
            'message' => 'Pengajuan surat disetujui dan surat berhasil dibuat.',
        ]);
    }

    public function reject(Request $request, LetterApplication $letterApplication): JsonResponse
    {
        if ($letterApplication->status !== 'pending') {
            throw ValidationException::withMessages(['status' => 'Pengajuan ini sudah diproses.']);
        }

        $data = $request->validate([
            'admin_notes' => ['required', 'string', 'max:2000'],
        ]);

        $letterApplication->update([
            'status' => 'rejected',
            'admin_notes' => $data['admin_notes'],
            'approved_by' => $request->user()->id,
            'approved_at' => now(),
        ]);

        AuditService::forModel('letter_application.rejected', $letterApplication);

        return response()->json([
            'application' => new LetterApplicationResource($letterApplication->fresh()->load(['resident', 'household.headOfFamily', 'template', 'approver'])),
            'message' => 'Pengajuan surat ditolak.',
        ]);
    }
}
