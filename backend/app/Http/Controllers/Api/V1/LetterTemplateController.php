<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\LetterTemplateResource;
use App\Models\LetterTemplate;
use App\Services\HtmlSanitizer;
use App\Support\AuditService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Validation\Rule;

class LetterTemplateController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $query = LetterTemplate::query()
            ->with('creator')
            ->when($request->filled('category'), fn ($builder) => $builder->where('category', $request->string('category')->toString()))
            ->when($request->boolean('active_only'), fn ($builder) => $builder->where('is_active', true))
            ->orderBy('category')
            ->orderBy('name');

        return LetterTemplateResource::collection(
            $query->paginate($request->integer('per_page', 30))->withQueryString()
        );
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validated($request);
        $template = LetterTemplate::create([
            ...$data,
            'created_by' => $request->user()->id,
        ]);

        AuditService::forModel('letter_template.created', $template, ['category' => $template->category]);

        return response()->json([
            'template' => new LetterTemplateResource($template->load('creator')),
            'message' => 'Master template surat berhasil dibuat.',
        ], 201);
    }

    public function show(LetterTemplate $letterTemplate): JsonResponse
    {
        return response()->json(['template' => new LetterTemplateResource($letterTemplate->load('creator'))]);
    }

    public function update(Request $request, LetterTemplate $letterTemplate): JsonResponse
    {
        $data = $this->validated($request);
        $letterTemplate->update($data);
        AuditService::forModel('letter_template.updated', $letterTemplate, ['category' => $letterTemplate->category]);

        return response()->json([
            'template' => new LetterTemplateResource($letterTemplate->fresh()->load('creator')),
            'message' => 'Master template surat berhasil diperbarui.',
        ]);
    }

    public function destroy(LetterTemplate $letterTemplate): JsonResponse
    {
        AuditService::forModel('letter_template.deleted', $letterTemplate);
        $letterTemplate->delete();

        return response()->json(['message' => 'Master template dihapus. Surat yang sudah dibuat tidak berubah.']);
    }

    /**
     * @return array<string, mixed>
     */
    private function validated(Request $request): array
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:150'],
            'category' => ['required', Rule::in(array_keys(LetterTemplate::CATEGORIES))],
            'content' => ['required', 'string', 'max:200000'],
            'is_active' => ['boolean'],
        ]);

        $data['content'] = HtmlSanitizer::clean($data['content']);

        if (trim(strip_tags($data['content'])) === '' && ! str_contains($data['content'], '{{qrcode}}')) {
            abort(422, 'Isi template tidak boleh kosong.');
        }

        return $data;
    }
}
