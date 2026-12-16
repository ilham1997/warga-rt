<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\CitizenSubmissionResource;
use App\Http\Resources\LetterApplicationResource;
use App\Http\Resources\LetterRequestResource;
use App\Http\Resources\LetterTemplateResource;
use App\Models\CitizenSubmission;
use App\Models\LetterApplication;
use App\Models\LetterRequest;
use App\Models\LetterTemplate;
use App\Models\Resident;
use App\Services\EntitlementService;
use App\Services\LetterGenerator;
use App\Support\AuditService;
use App\Support\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class PortalController extends Controller
{
    public function __construct(private readonly EntitlementService $entitlements) {}

    public function overview(): JsonResponse
    {
        $resident = $this->resident();

        $applications = LetterApplication::query()
            ->where('resident_id', $resident->id)
            ->with(['template', 'letter'])
            ->latest()
            ->limit(10)
            ->get();

        $submissions = CitizenSubmission::query()
            ->where('resident_id', $resident->id)
            ->latest()
            ->limit(10)
            ->get();

        $templates = LetterTemplate::query()
            ->where('is_active', true)
            ->orderBy('category')
            ->orderBy('name')
            ->get();

        return response()->json([
            'resident' => [
                'id' => $resident->id,
                'full_name' => $resident->full_name,
                'nik' => $resident->nik,
                'household_id' => $resident->household_id,
                'kk_number' => $resident->household?->kk_number,
                'address' => $resident->household?->address,
                'phone' => $resident->phone,
            ],
            'counts' => [
                'applications_pending' => LetterApplication::query()->where('resident_id', $resident->id)->where('status', 'pending')->count(),
                'submissions_open' => CitizenSubmission::query()->where('resident_id', $resident->id)->whereIn('status', ['new', 'in_progress'])->count(),
            ],
            'applications' => ['data' => LetterApplicationResource::collection($applications)->resolve()],
            'submissions' => ['data' => CitizenSubmissionResource::collection($submissions)->resolve()],
            'templates' => ['data' => LetterTemplateResource::collection($templates)->resolve()],
        ]);
    }

    public function submissions(Request $request): JsonResponse
    {
        $resident = $this->resident();
        $items = CitizenSubmission::query()
            ->where('resident_id', $resident->id)
            ->when($request->filled('type'), fn ($builder) => $builder->where('type', $request->string('type')->toString()))
            ->latest()
            ->limit(50)
            ->get();

        return response()->json(['data' => CitizenSubmissionResource::collection($items)]);
    }

    public function storeSubmission(Request $request): JsonResponse
    {
        $resident = $this->resident();
        $data = $request->validate([
            'type' => ['required', Rule::in(array_keys(CitizenSubmission::TYPES))],
            'subject' => ['nullable', 'string', 'max:180'],
            'message' => ['required', 'string', 'max:3000'],
        ]);

        $type = $data['type'];
        $submission = CitizenSubmission::create([
            'tenant_id' => TenantContext::id(),
            'household_id' => $resident->household_id,
            'resident_id' => $resident->id,
            'type' => $type,
            'subject' => ($data['subject'] ?? null) ?: (CitizenSubmission::TYPES[$type] ?? 'Pesan warga'),
            'message' => $data['message'],
            'status' => 'new',
            'priority' => $type === 'panic' ? 'urgent' : 'normal',
        ]);

        AuditService::forModel('citizen_submission.created', $submission, ['type' => $type]);

        return response()->json([
            'submission' => new CitizenSubmissionResource($submission->load(['resident', 'household.headOfFamily'])),
            'message' => 'Pesan berhasil dikirim ke pengurus RT.',
        ], 201);
    }

    public function applications(): JsonResponse
    {
        $resident = $this->resident();
        $applications = LetterApplication::query()
            ->where('resident_id', $resident->id)
            ->with(['template', 'letter', 'approver'])
            ->latest()
            ->limit(50)
            ->get();

        return response()->json(['data' => LetterApplicationResource::collection($applications)]);
    }

    public function storeApplication(Request $request): JsonResponse
    {
        $resident = $this->resident();
        $data = $request->validate([
            'letter_type' => ['required', Rule::in(array_keys(LetterRequest::TYPES))],
            'letter_template_id' => [
                'nullable',
                Rule::exists('letter_templates', 'id')
                    ->where(fn ($query) => $query->where('tenant_id', TenantContext::id())->where('is_active', true)),
            ],
            'recipient' => ['nullable', 'string', 'max:255'],
            'purpose' => ['required', 'string', 'max:2000'],
        ]);

        $application = LetterApplication::create([
            'tenant_id' => TenantContext::id(),
            'household_id' => $resident->household_id,
            'resident_id' => $resident->id,
            'letter_template_id' => $data['letter_template_id'] ?? null,
            'letter_type' => $data['letter_type'],
            'recipient' => $data['recipient'] ?? null,
            'purpose' => $data['purpose'],
            'status' => 'pending',
        ]);

        AuditService::forModel('letter_application.created', $application, ['letter_type' => $application->letter_type]);

        return response()->json([
            'application' => new LetterApplicationResource($application->load(['template'])),
            'message' => 'Pengajuan surat dikirim. Menunggu persetujuan pengurus RT.',
        ], 201);
    }

    public function letters(): JsonResponse
    {
        $resident = $this->resident();
        $letters = LetterRequest::query()
            ->where('resident_id', $resident->id)
            ->with(['template'])
            ->latest()
            ->limit(50)
            ->get();

        return response()->json(['data' => LetterRequestResource::collection($letters)]);
    }

    public function letterPdf(LetterRequest $letter, LetterGenerator $generator): Response
    {
        $this->ensureOwnLetter($letter);

        return response($generator->pdf($letter), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="surat-'.$letter->letter_number.'.pdf"',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    public function letterDocx(LetterRequest $letter, LetterGenerator $generator): Response
    {
        $this->ensureOwnLetter($letter);

        return response($generator->docx($letter), 200, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'Content-Disposition' => 'attachment; filename="surat-'.$letter->letter_number.'.docx"',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    private function resident(): Resident
    {
        abort_unless($this->entitlements->allowsResidentPortal(TenantContext::tenant()), 403, 'Fitur portal warga tidak tersedia pada paket RT ini.');

        $membership = TenantContext::membership();
        abort_unless($membership?->resident_id, 403, 'Akun ini tidak terhubung dengan data warga.');

        return Resident::query()->with('household')->findOrFail($membership->resident_id);
    }

    private function ensureOwnLetter(LetterRequest $letter): void
    {
        if ($letter->resident_id !== $this->resident()->id) {
            throw ValidationException::withMessages(['letter' => 'Surat ini bukan milik akun Anda.']);
        }
    }
}
