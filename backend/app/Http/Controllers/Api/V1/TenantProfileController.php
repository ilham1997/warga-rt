<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Tenant\UpdateTenantProfileRequest;
use App\Http\Resources\TenantResource;
use App\Models\Tenant;
use App\Services\EntitlementService;
use App\Support\AuditService;
use App\Support\RegionResolver;
use App\Support\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class TenantProfileController extends Controller
{
    public function show(): JsonResponse
    {
        return response()->json(['tenant' => new TenantResource(TenantContext::tenant())]);
    }

    public function logo(string $tenant): StreamedResponse
    {
        $model = Tenant::query()->findOrFail($tenant);
        $logoPath = $model->logo_path;

        if (! $logoPath) {
            abort(404);
        }

        $disk = Storage::disk('local')->exists($logoPath)
            ? Storage::disk('local')
            : (Storage::disk('public')->exists($logoPath) ? Storage::disk('public') : null);

        if ($disk === null) {
            abort(404);
        }

        return $disk->response($logoPath, null, [
            'Cache-Control' => 'private, max-age=300',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    public function updateLogo(Request $request, EntitlementService $entitlements): JsonResponse
    {
        $tenant = TenantContext::tenant();
        $request->validate([
            'logo' => ['required', 'image', 'mimes:png,jpg,jpeg,webp', 'max:2048'],
        ]);

        if (! $entitlements->withinStorageLimit($tenant, (int) $request->file('logo')->getSize())) {
            throw ValidationException::withMessages([
                'logo' => 'Kuota penyimpanan paket RT tidak mencukupi untuk mengunggah logo ini.',
            ]);
        }

        $oldLogo = $tenant->logo_path;
        $path = $request->file('logo')->store('tenant-logos', 'local');
        $tenant->update(['logo_path' => $path]);

        if ($oldLogo) {
            Storage::disk('local')->delete($oldLogo);
            Storage::disk('public')->delete($oldLogo);
        }

        AuditService::forModel('tenant.logo_updated', $tenant);

        return response()->json([
            'tenant' => new TenantResource($tenant->fresh()),
            'message' => 'Logo/foto lingkungan RT diperbarui.',
        ]);
    }

    public function updateCoordinates(Request $request): JsonResponse
    {
        $tenant = TenantContext::tenant();
        $data = $request->validate([
            'latitude' => ['required', 'numeric', 'between:-90,90'],
            'longitude' => ['required', 'numeric', 'between:-180,180'],
        ]);

        $tenant->update($data);
        AuditService::forModel('tenant.coordinates_updated', $tenant, [
            'latitude' => (float) $tenant->latitude,
            'longitude' => (float) $tenant->longitude,
        ]);

        return response()->json([
            'tenant' => new TenantResource($tenant->fresh()),
            'message' => 'Titik koordinat sekretariat RT diperbarui.',
        ]);
    }

    public function update(UpdateTenantProfileRequest $request, RegionResolver $regions): JsonResponse
    {
        $tenant = TenantContext::tenant();
        $data = $request->validated();

        if (! TenantContext::can('coordinates.manage')) {
            unset($data['latitude'], $data['longitude']);
        }

        $region = $regions->resolve(
            $data['province_code'],
            $data['regency_code'],
            $data['district_code'],
            $data['village_code'],
        );

        $tenant->update([
            ...$data,
            ...$region,
        ]);

        AuditService::forModel('tenant.profile.updated', $tenant, ['fields' => array_keys($request->validated())]);

        return response()->json([
            'tenant' => new TenantResource($tenant->fresh()),
            'message' => 'Profil RT berhasil diperbarui.',
        ]);
    }
}
