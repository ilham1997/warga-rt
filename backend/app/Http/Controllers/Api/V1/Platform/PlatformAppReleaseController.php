<?php

namespace App\Http\Controllers\Api\V1\Platform;

use App\Http\Controllers\Controller;
use App\Http\Resources\AppReleaseResource;
use App\Models\AppRelease;
use App\Support\AuditService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class PlatformAppReleaseController extends Controller
{
    public function index(): JsonResponse
    {
        $releases = AppRelease::query()
            ->with('uploadedBy')
            ->orderByDesc('published_at')
            ->orderByDesc('created_at')
            ->get();

        return response()->json([
            'data' => AppReleaseResource::collection($releases),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'version' => ['required', 'string', 'max:50', 'unique:app_releases,version'],
            'release_notes' => ['nullable', 'string', 'max:5000'],
            'file' => ['required', 'file', 'max:204800'],
        ]);

        $file = $request->file('file');

        if (strtolower($file->getClientOriginalExtension()) !== 'apk') {
            throw ValidationException::withMessages([
                'file' => 'Berkas aplikasi harus berupa file APK Android (.apk).',
            ]);
        }

        $path = $file->store('app-releases', 'local');

        $release = AppRelease::create([
            'version' => trim($data['version']),
            'original_filename' => $file->getClientOriginalName(),
            'file_path' => $path,
            'file_size' => (int) $file->getSize(),
            'checksum' => hash_file('sha256', $file->getRealPath()) ?: null,
            'release_notes' => $data['release_notes'] ?? null,
            'uploaded_by' => $request->user()->id,
            'published_at' => now(),
        ]);

        AuditService::log('platform.app_release.uploaded', AppRelease::class, $release->id, [
            'version' => $release->version,
            'filename' => $release->original_filename,
            'file_size' => $release->file_size,
        ], null, $request->user());

        return response()->json([
            'release' => new AppReleaseResource($release->load('uploadedBy')),
            'message' => 'Aplikasi versi '.$release->version.' berhasil diunggah.',
        ], 201);
    }

    public function destroy(Request $request, AppRelease $appRelease): JsonResponse
    {
        $this->deleteFile($appRelease);

        AuditService::log('platform.app_release.deleted', AppRelease::class, $appRelease->id, [
            'version' => $appRelease->version,
        ], null, $request->user());

        $appRelease->delete();

        return response()->json([
            'message' => 'Rilis aplikasi versi '.$appRelease->version.' dihapus.',
        ]);
    }

    public function download(AppRelease $appRelease): StreamedResponse
    {
        abort_unless(Storage::disk('local')->exists($appRelease->file_path), 404, 'Berkas aplikasi tidak ditemukan.');

        AuditService::log('platform.app_release.downloaded', AppRelease::class, $appRelease->id, [
            'version' => $appRelease->version,
        ]);

        return Storage::disk('local')->download(
            $appRelease->file_path,
            'wargart-v'.$appRelease->version.'.apk',
            ['Content-Type' => 'application/vnd.android.package-archive'],
        );
    }

    private function deleteFile(AppRelease $appRelease): void
    {
        if (Storage::disk('local')->exists($appRelease->file_path)) {
            Storage::disk('local')->delete($appRelease->file_path);
        }

        if (Storage::disk('public')->exists($appRelease->file_path)) {
            Storage::disk('public')->delete($appRelease->file_path);
        }
    }
}
