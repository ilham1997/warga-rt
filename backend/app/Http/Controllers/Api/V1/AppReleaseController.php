<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\AppReleaseResource;
use App\Models\AppRelease;
use App\Support\AuditService;
use App\Support\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AppReleaseController extends Controller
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

    public function download(AppRelease $appRelease): StreamedResponse
    {
        abort_unless(Storage::disk('local')->exists($appRelease->file_path), 404, 'Berkas aplikasi tidak ditemukan.');

        AuditService::log('app_release.downloaded', AppRelease::class, $appRelease->id, [
            'version' => $appRelease->version,
        ], TenantContext::id());

        return Storage::disk('local')->download(
            $appRelease->file_path,
            'wargart-v'.$appRelease->version.'.apk',
            ['Content-Type' => 'application/vnd.android.package-archive'],
        );
    }
}
