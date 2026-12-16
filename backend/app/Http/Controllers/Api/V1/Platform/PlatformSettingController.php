<?php

namespace App\Http\Controllers\Api\V1\Platform;

use App\Http\Controllers\Controller;
use App\Models\AppSetting;
use App\Support\AuditService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Validation\Rule;

class PlatformSettingController extends Controller
{
    public function show(): JsonResponse
    {
        return response()->json(['data' => $this->payload()]);
    }

    public function update(Request $request): JsonResponse
    {
        if ($request->has('payment_gateway_enabled')) {
            $request->merge([
                'payment_gateway_enabled' => filter_var(
                    $request->input('payment_gateway_enabled'),
                    FILTER_VALIDATE_BOOLEAN,
                    FILTER_NULL_ON_FAILURE,
                ),
            ]);
        }

        $data = $request->validate([
            'app_name' => ['required', 'string', 'max:120'],
            'app_description' => ['nullable', 'string', 'max:1000'],
            'logo' => ['nullable', 'image', 'mimes:png,jpg,jpeg,webp', 'max:2048'],
            'login_background' => ['nullable', 'image', 'mimes:png,jpg,jpeg,webp', 'max:4096'],
            'clear_login_background' => ['nullable', 'boolean'],
            'payment_gateway_enabled' => ['nullable', 'boolean'],
            'payment_gateway_provider' => ['nullable', Rule::in(['manual', 'midtrans', 'xendit', 'wijayapay'])],
            'payment_gateway_merchant_id' => ['nullable', 'string', 'max:120'],
            'payment_gateway_server_key' => ['nullable', 'string', 'max:255'],
            'payment_gateway_webhook_token' => ['nullable', 'string', 'max:255'],
            'clear_payment_gateway_server_key' => ['nullable', 'boolean'],
            'clear_payment_gateway_webhook_token' => ['nullable', 'boolean'],
        ]);

        $oldLogo = AppSetting::get('logo_path');
        $oldLoginBackground = AppSetting::get('login_background_path');

        AppSetting::put('app_name', $data['app_name']);
        AppSetting::put('app_description', $data['app_description'] ?? null);

        foreach (['payment_gateway_provider', 'payment_gateway_merchant_id'] as $key) {
            if (array_key_exists($key, $data)) {
                AppSetting::put($key, $data[$key]);
            }
        }

        if (! empty($data['clear_payment_gateway_server_key'])) {
            AppSetting::putEncrypted('payment_gateway_server_key', null);
        } elseif (! empty($data['payment_gateway_server_key'])) {
            AppSetting::putEncrypted('payment_gateway_server_key', $data['payment_gateway_server_key']);
        }

        if (! empty($data['clear_payment_gateway_webhook_token'])) {
            AppSetting::putEncrypted('payment_gateway_webhook_token', null);
        } elseif (! empty($data['payment_gateway_webhook_token'])) {
            AppSetting::putEncrypted('payment_gateway_webhook_token', $data['payment_gateway_webhook_token']);
        }

        if (array_key_exists('payment_gateway_enabled', $data)) {
            AppSetting::put('payment_gateway_enabled', ($data['payment_gateway_enabled'] ?? false) ? 'true' : 'false');
        }

        if ($request->hasFile('logo')) {
            $path = $request->file('logo')->store('branding', 'local');
            AppSetting::put('logo_path', $path);

            if ($oldLogo) {
                Storage::disk('local')->delete($oldLogo);
                Storage::disk('public')->delete($oldLogo);
            }
        }

        if (! empty($data['clear_login_background'])) {
            AppSetting::put('login_background_path', null);

            if ($oldLoginBackground) {
                Storage::disk('local')->delete($oldLoginBackground);
                Storage::disk('public')->delete($oldLoginBackground);
            }
        } elseif ($request->hasFile('login_background')) {
            $path = $request->file('login_background')->store('login-backgrounds', 'local');
            AppSetting::put('login_background_path', $path);

            if ($oldLoginBackground) {
                Storage::disk('local')->delete($oldLoginBackground);
                Storage::disk('public')->delete($oldLoginBackground);
            }
        }

        AuditService::log('platform.settings.updated', AppSetting::class, null, [
            'app_name' => $data['app_name'],
            'logo_changed' => $request->hasFile('logo'),
            'login_background_changed' => $request->hasFile('login_background') || ! empty($data['clear_login_background']),
            'gateway_key_changed' => ! empty($data['payment_gateway_server_key']) || ! empty($data['clear_payment_gateway_server_key']),
        ]);

        return response()->json([
            'data' => $this->payload(),
            'message' => 'Pengaturan aplikasi diperbarui.',
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function payload(): array
    {
        $logoPath = AppSetting::get('logo_path');
        $loginBackgroundPath = AppSetting::get('login_background_path');
        $logoUrl = null;
        $loginBackgroundUrl = null;

        if ($logoPath) {
            $version = Storage::disk('local')->exists($logoPath)
                ? Storage::disk('local')->lastModified($logoPath)
                : (Storage::disk('public')->exists($logoPath) ? Storage::disk('public')->lastModified($logoPath) : time());
            $logoUrl = URL::temporarySignedRoute('settings.logo', now()->addMinutes(60), ['v' => $version]);
        }

        if ($loginBackgroundPath) {
            $version = Storage::disk('local')->exists($loginBackgroundPath)
                ? Storage::disk('local')->lastModified($loginBackgroundPath)
                : (Storage::disk('public')->exists($loginBackgroundPath) ? Storage::disk('public')->lastModified($loginBackgroundPath) : time());
            $loginBackgroundUrl = URL::temporarySignedRoute('settings.login-background', now()->addMinutes(60), ['v' => $version]);
        }

        return [
            'app_name' => AppSetting::get('app_name', 'WargaRT'),
            'app_description' => AppSetting::get(
                'app_description',
                'Aplikasi pendataan warga, Kartu Keluarga, iuran, dan data sosial untuk pengurus RT.',
            ),
            'logo_path' => $logoPath,
            'logo_url' => $logoUrl,
            'login_background_path' => $loginBackgroundPath,
            'login_background_url' => $loginBackgroundUrl,
            'payment_gateway_enabled' => AppSetting::get('payment_gateway_enabled', 'false') === 'true',
            'payment_gateway_provider' => AppSetting::get('payment_gateway_provider', 'manual'),
            'payment_gateway_merchant_id' => AppSetting::get('payment_gateway_merchant_id'),
            'payment_gateway_server_key_set' => AppSetting::getEncrypted('payment_gateway_server_key') !== null
                || filled(config('services.wijayapay.api_key')),
            'payment_gateway_webhook_token_set' => AppSetting::getEncrypted('payment_gateway_webhook_token') !== null,
        ];
    }
}
