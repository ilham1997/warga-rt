<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\PrivacyIncident;
use App\Models\PrivacyRequest;
use App\Models\TenantUser;
use App\Models\User;
use App\Services\EntitlementService;
use App\Support\AuditService;
use App\Support\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class PrivacyController extends Controller
{
    public function __construct(private readonly EntitlementService $entitlements) {}

    public function requests(Request $request): JsonResponse
    {
        $canManage = TenantContext::can('settings.manage');
        $query = PrivacyRequest::query()
            ->with(['requester:id,name,email', 'handler:id,name'])
            ->when(! $canManage, fn ($builder) => $builder->where('requested_by', $request->user()->id))
            ->latest();

        return response()->json($query->paginate($request->integer('per_page', 20))->withQueryString());
    }

    public function storeRequest(Request $request): JsonResponse
    {
        $data = $request->validate([
            'type' => ['required', Rule::in(array_keys(PrivacyRequest::TYPES))],
            'description' => ['required', 'string', 'max:3000'],
            'resident_id' => [
                'nullable',
                Rule::exists('residents', 'id')->where(fn ($query) => $query->where('tenant_id', TenantContext::id())),
            ],
        ]);

        $privacyRequest = PrivacyRequest::create([
            ...$data,
            'tenant_id' => TenantContext::id(),
            'requested_by' => $request->user()->id,
            'resident_id' => $data['resident_id'] ?? TenantContext::membership()?->resident_id,
            'status' => 'open',
            'due_at' => now()->addDays((int) config('privacy.request_due_days', 30)),
        ]);

        AuditService::forModel('privacy.request_created', $privacyRequest, ['type' => $privacyRequest->type]);

        return response()->json([
            'request' => $privacyRequest->load(['requester:id,name,email', 'handler:id,name']),
            'message' => 'Permintaan privasi berhasil dicatat.',
        ], 201);
    }

    public function updateRequest(Request $request, PrivacyRequest $privacyRequest): JsonResponse
    {
        $this->ensureManager();

        $data = $request->validate([
            'status' => ['required', Rule::in(array_keys(PrivacyRequest::STATUSES))],
            'resolution_notes' => ['nullable', 'string', 'max:3000'],
            'identity_verified' => ['nullable', 'boolean'],
        ]);

        $identityVerifiedAt = $privacyRequest->identity_verified_at;

        if (array_key_exists('identity_verified', $data)) {
            $identityVerifiedAt = $data['identity_verified']
                ? ($privacyRequest->identity_verified_at ?? now())
                : null;
        }

        if ($data['status'] === 'completed' && $identityVerifiedAt === null) {
            throw ValidationException::withMessages([
                'identity_verified' => 'Verifikasi identitas pemohon wajib diselesaikan sebelum permintaan ditandai selesai.',
            ]);
        }

        $privacyRequest->update([
            'status' => $data['status'],
            'resolution_notes' => $data['resolution_notes'] ?? null,
            'handled_by' => $request->user()->id,
            'resolved_at' => in_array($data['status'], ['completed', 'rejected'], true) ? now() : null,
            'identity_verified_at' => $identityVerifiedAt,
            'identity_verified_by' => $identityVerifiedAt !== null ? ($privacyRequest->identity_verified_by ?? $request->user()->id) : null,
        ]);

        AuditService::forModel('privacy.request_updated', $privacyRequest, ['status' => $data['status']]);

        return response()->json([
            'request' => $privacyRequest->fresh()->load(['requester:id,name,email', 'handler:id,name']),
            'message' => 'Status permintaan privasi diperbarui.',
        ]);
    }

    public function incidents(Request $request): JsonResponse
    {
        $this->ensureManager();

        return response()->json(
            PrivacyIncident::query()
                ->with(['reporter:id,name,email', 'handler:id,name'])
                ->latest()
                ->paginate($request->integer('per_page', 20))
                ->withQueryString()
        );
    }

    public function storeIncident(Request $request): JsonResponse
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:180'],
            'severity' => ['required', Rule::in(array_keys(PrivacyIncident::SEVERITIES))],
            'description' => ['required', 'string', 'max:4000'],
            'occurred_at' => ['nullable', 'date'],
        ]);

        $incident = PrivacyIncident::create([
            ...$data,
            'tenant_id' => TenantContext::id(),
            'reported_by' => $request->user()->id,
            'status' => 'open',
        ]);

        AuditService::forModel('privacy.incident_reported', $incident, [
            'severity' => $incident->severity,
        ]);

        $this->notifyIncident($incident);

        return response()->json([
            'incident' => $incident->fresh()->load(['reporter:id,name,email', 'handler:id,name']),
            'message' => 'Laporan dugaan insiden privasi berhasil dicatat.',
        ], 201);
    }

    public function updateIncident(Request $request, PrivacyIncident $privacyIncident): JsonResponse
    {
        $this->ensureManager();

        $data = $request->validate([
            'status' => ['required', Rule::in(array_keys(PrivacyIncident::STATUSES))],
            'severity' => ['sometimes', Rule::in(array_keys(PrivacyIncident::SEVERITIES))],
            'remediation_notes' => ['nullable', 'string', 'max:4000'],
        ]);

        $privacyIncident->update([
            'status' => $data['status'],
            'severity' => $data['severity'] ?? $privacyIncident->severity,
            'remediation_notes' => $data['remediation_notes'] ?? $privacyIncident->remediation_notes,
            'handled_by' => $request->user()->id,
            'resolved_at' => $data['status'] === 'resolved' ? now() : null,
        ]);

        AuditService::forModel('privacy.incident_updated', $privacyIncident, ['status' => $data['status']]);

        $this->notifyIncident($privacyIncident);

        return response()->json([
            'incident' => $privacyIncident->fresh()->load(['reporter:id,name,email', 'handler:id,name']),
            'message' => 'Status insiden privasi diperbarui.',
        ]);
    }

    public function compliance(): JsonResponse
    {
        $tenant = TenantContext::tenant();

        return response()->json([
            'compliance' => [
                'privacy_legal_reviewed_at' => $tenant->privacy_legal_reviewed_at?->toIso8601String(),
                'privacy_dpa_reference' => $tenant->privacy_dpa_reference,
                'privacy_review_notes' => $tenant->privacy_review_notes,
                'has_legal_document' => ! empty($tenant->privacy_legal_document_path),
                'privacy_legal_document_name' => $tenant->privacy_legal_document_name,
            ],
        ]);
    }

    public function uploadComplianceDocument(Request $request): JsonResponse
    {
        $this->ensureManager();

        $request->validate([
            'document' => ['required', 'file', 'mimes:pdf,jpg,jpeg,png,webp', 'max:5120'],
        ]);

        $tenant = TenantContext::tenant();
        $old = $tenant->privacy_legal_document_path;
        $file = $request->file('document');

        if (! $this->entitlements->withinStorageLimit($tenant, (int) $file->getSize())) {
            throw ValidationException::withMessages([
                'document' => 'Kuota penyimpanan paket RT tidak mencukupi untuk mengunggah dokumen ini.',
            ]);
        }

        $path = $file->store('privacy-documents', 'local');

        $tenant->update([
            'privacy_legal_document_path' => $path,
            'privacy_legal_document_name' => $file->getClientOriginalName(),
        ]);

        if ($old) {
            Storage::disk('local')->delete($old);
        }

        AuditService::forModel('privacy.legal_document_uploaded', $tenant, [
            'filename' => $file->getClientOriginalName(),
        ]);

        return response()->json([
            'compliance' => [
                'privacy_legal_reviewed_at' => $tenant->fresh()->privacy_legal_reviewed_at?->toIso8601String(),
                'privacy_dpa_reference' => $tenant->fresh()->privacy_dpa_reference,
                'privacy_review_notes' => $tenant->fresh()->privacy_review_notes,
                'has_legal_document' => true,
                'privacy_legal_document_name' => $tenant->fresh()->privacy_legal_document_name,
            ],
            'message' => 'Dokumen bukti hukum/DPA berhasil diunggah.',
        ], 201);
    }

    public function complianceDocument(): StreamedResponse
    {
        $this->ensureManager();

        $tenant = TenantContext::tenant();
        abort_unless($tenant->privacy_legal_document_path && Storage::disk('local')->exists($tenant->privacy_legal_document_path), 404);

        AuditService::forModel('privacy.legal_document_downloaded', $tenant);

        return Storage::disk('local')->download(
            $tenant->privacy_legal_document_path,
            $tenant->privacy_legal_document_name ?: 'dokumen-hukum-dpa',
        );
    }

    public function updateCompliance(Request $request): JsonResponse
    {
        $this->ensureManager();

        $data = $request->validate([
            'privacy_legal_reviewed_at' => ['nullable', 'date'],
            'privacy_dpa_reference' => ['nullable', 'string', 'max:120'],
            'privacy_review_notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $tenant = TenantContext::tenant();
        $tenant->update($data);

        AuditService::forModel('privacy.compliance_updated', $tenant, ['fields' => array_keys($data)]);

        return response()->json([
            'compliance' => [
                'privacy_legal_reviewed_at' => $tenant->fresh()->privacy_legal_reviewed_at?->toIso8601String(),
                'privacy_dpa_reference' => $tenant->fresh()->privacy_dpa_reference,
                'privacy_review_notes' => $tenant->fresh()->privacy_review_notes,
                'has_legal_document' => ! empty($tenant->fresh()->privacy_legal_document_path),
                'privacy_legal_document_name' => $tenant->fresh()->privacy_legal_document_name,
            ],
            'message' => 'Catatan kepatuhan privasi diperbarui.',
        ]);
    }

    private function notifyIncident(PrivacyIncident $incident): void
    {
        $tenant = TenantContext::tenant();
        $emails = TenantUser::query()
            ->where('tenant_id', $tenant->id)
            ->whereIn('role', ['owner', 'admin'])
            ->where('status', 'active')
            ->whereHas('user')
            ->with('user')
            ->get()
            ->pluck('user.email')
            ->filter()
            ->all();

        $platformEmails = User::query()
            ->where('is_platform_admin', true)
            ->where('platform_active', true)
            ->pluck('email')
            ->all();

        $extra = config('privacy.incident_notification_email');
        $recipients = array_values(array_unique(array_filter([...$emails, ...$platformEmails, $extra])));

        if ($recipients === []) {
            return;
        }

        $severity = PrivacyIncident::SEVERITIES[$incident->severity] ?? $incident->severity;
        $status = PrivacyIncident::STATUSES[$incident->status] ?? $incident->status;

        try {
            Mail::raw(
                "Insiden privasi WargaRT RT {$tenant->name}\n\n"
                ."Judul: {$incident->title}\nKeparahan: {$severity}\nStatus: {$status}\n"
                ."Deskripsi: {$incident->description}\n"
                .($incident->remediation_notes ? "Remediasi: {$incident->remediation_notes}\n" : '')
                .'Mohon tindak lanjuti prosedur penanganan insiden data pribadi.',
                function ($message) use ($recipients, $tenant, $incident): void {
                    $message->to($recipients)->subject('Insiden privasi RT '.$tenant->name.': '.$incident->title);
                },
            );

            $incident->update(['notified_at' => now()]);
            AuditService::forModel('privacy.incident_notified', $incident, ['recipients' => count($recipients)]);
        } catch (\Throwable $exception) {
            Log::warning('Notifikasi insiden privasi gagal dikirim: '.$exception->getMessage());
        }
    }

    private function ensureManager(): void
    {
        if (! TenantContext::can('settings.manage')) {
            throw ValidationException::withMessages([
                'permission' => 'Hanya pemilik/admin RT yang dapat mengelola permintaan dan insiden privasi.',
            ]);
        }
    }
}
