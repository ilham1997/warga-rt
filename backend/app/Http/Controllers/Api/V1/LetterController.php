<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Letter\StoreLetterRequest;
use App\Http\Resources\LetterRequestResource;
use App\Models\LetterRequest;
use App\Models\LetterTemplate;
use App\Models\Resident;
use App\Services\LetterGenerator;
use App\Services\LetterService;
use App\Support\AuditService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Illuminate\Validation\ValidationException;

class LetterController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $query = LetterRequest::query()
            ->with(['resident', 'household.headOfFamily', 'creator'])
            ->when($request->filled('letter_type'), fn ($builder) => $builder->where('letter_type', $request->string('letter_type')->toString()))
            ->when($request->filled('q'), function ($builder) use ($request): void {
                $search = '%'.$request->string('q')->toString().'%';
                $builder->where(function ($query) use ($search): void {
                    $query->where('letter_number', 'like', $search)
                        ->orWhere('purpose', 'like', $search)
                        ->orWhereHas('resident', fn ($residentQuery) => $residentQuery->where('full_name', 'like', $search));
                });
            })
            ->latest('letter_date');

        return LetterRequestResource::collection(
            $query->paginate($request->integer('per_page', 15))->withQueryString()
        );
    }

    public function store(StoreLetterRequest $request, LetterService $letters): JsonResponse
    {
        $data = $request->validated();
        $resident = Resident::query()->with('household')->findOrFail($data['resident_id']);

        if ($resident->household === null) {
            throw ValidationException::withMessages([
                'resident_id' => 'Warga belum terhubung dengan Kartu Keluarga.',
            ]);
        }

        $template = null;

        if (! empty($data['letter_template_id'])) {
            $template = LetterTemplate::query()
                ->where('is_active', true)
                ->findOrFail($data['letter_template_id']);
        }

        $letter = $letters->create($resident, $data, $request->user(), $template);

        AuditService::forModel('letter.created', $letter, [
            'letter_type' => $letter->letter_type,
            'letter_number' => $letter->letter_number,
            'template_id' => $template?->id,
        ]);

        return response()->json([
            'letter' => new LetterRequestResource($letter->load(['resident', 'household.headOfFamily', 'creator', 'template'])),
            'message' => 'Surat pengantar berhasil dibuat.',
        ], 201);
    }

    public function show(LetterRequest $letter): JsonResponse
    {
        return response()->json([
            'letter' => new LetterRequestResource($letter->load(['resident', 'household.headOfFamily', 'creator'])),
        ]);
    }

    public function pdf(LetterRequest $letter, LetterGenerator $generator): Response
    {
        AuditService::forModel('letter.downloaded_pdf', $letter);

        return response($generator->pdf($letter), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="'.$this->filename($letter, 'pdf').'"',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    public function docx(LetterRequest $letter, LetterGenerator $generator): Response
    {
        AuditService::forModel('letter.downloaded_docx', $letter);

        return response($generator->docx($letter), 200, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'Content-Disposition' => 'attachment; filename="'.$this->filename($letter, 'docx').'"',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    private function filename(LetterRequest $letter, string $extension): string
    {
        $slug = str_replace('/', '-', $letter->letter_number);

        return 'surat-pengantar-'.$slug.'.'.$extension;
    }
}
