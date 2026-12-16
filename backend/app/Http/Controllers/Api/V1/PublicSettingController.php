<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\AppSetting;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Symfony\Component\HttpFoundation\StreamedResponse;

class PublicSettingController extends Controller
{
    public function __invoke(): JsonResponse
    {
        $logoPath = AppSetting::get('logo_path');
        $loginBackgroundPath = AppSetting::get('login_background_path');

        return response()->json([
            'data' => [
                'app_name' => AppSetting::get('app_name', 'WargaRT'),
                'app_description' => AppSetting::get(
                    'app_description',
                    'Aplikasi pendataan warga, Kartu Keluarga, iuran, dan data sosial untuk pengurus RT.',
                ),
                'logo_url' => $logoPath ? URL::temporarySignedRoute('settings.logo', now()->addMinutes(60)) : null,
                'login_background_url' => $loginBackgroundPath
                    ? URL::temporarySignedRoute('settings.login-background', now()->addMinutes(60))
                    : null,
            ],
        ]);
    }

    public function logo(): StreamedResponse
    {
        return $this->fileResponse(AppSetting::get('logo_path'));
    }

    public function loginBackground(): StreamedResponse
    {
        return $this->fileResponse(AppSetting::get('login_background_path'));
    }

    private function fileResponse(?string $path): StreamedResponse
    {
        if (! $path) {
            abort(404);
        }

        $disk = Storage::disk('local')->exists($path)
            ? Storage::disk('local')
            : (Storage::disk('public')->exists($path) ? Storage::disk('public') : null);

        if ($disk === null) {
            abort(404);
        }

        return $disk->response($path, null, [
            'Cache-Control' => 'public, max-age=300',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
