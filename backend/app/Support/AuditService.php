<?php

namespace App\Support;

use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

final class AuditService
{
    /**
     * @param  array<string, mixed>  $metadata
     */
    public static function log(
        string $action,
        string $entityType,
        ?string $entityId = null,
        array $metadata = [],
        ?string $tenantId = null,
        ?User $actor = null,
    ): AuditLog {
        $request = app()->runningInConsole() && ! app()->runningUnitTests() ? null : request();
        $user = $actor ?? Auth::user();
        [$latitude, $longitude] = self::coordinates($request);

        return AuditLog::create([
            'tenant_id' => $tenantId ?? TenantContext::id(),
            'user_id' => $user?->id,
            'action' => $action,
            'entity_type' => $entityType,
            'entity_id' => $entityId,
            'metadata' => self::sanitize($metadata),
            'ip_address' => $request?->ip(),
            'latitude' => $latitude,
            'longitude' => $longitude,
            'user_agent' => $request ? substr((string) $request->userAgent(), 0, 255) : null,
        ]);
    }

    /**
     * @return array{0: float|null, 1: float|null}
     */
    private static function coordinates(?Request $request): array
    {
        if ($request === null) {
            return [null, null];
        }

        $latitude = $request->header('X-Latitude', $request->input('latitude'));
        $longitude = $request->header('X-Longitude', $request->input('longitude'));

        if (! is_numeric($latitude) || ! is_numeric($longitude)) {
            return [null, null];
        }

        $latitude = (float) $latitude;
        $longitude = (float) $longitude;

        if ($latitude < -90 || $latitude > 90 || $longitude < -180 || $longitude > 180) {
            return [null, null];
        }

        return [round($latitude, 7), round($longitude, 7)];
    }

    public static function forModel(string $action, Model $model, array $metadata = []): AuditLog
    {
        return self::log(
            $action,
            $model::class,
            (string) $model->getKey(),
            $metadata,
            $model->getAttribute('tenant_id'),
        );
    }

    /**
     * Sensitive identifiers must never be written to audit metadata.
     *
     * @param  array<string, mixed>  $metadata
     * @return array<string, mixed>
     */
    private static function sanitize(array $metadata): array
    {
        $blocked = ['nik', 'kk_number', 'password', 'token', 'reference_number', 'server_key', 'webhook_token', 'proof_path'];
        $clean = [];

        foreach ($metadata as $key => $value) {
            $normalizedKey = strtolower((string) $key);

            if (in_array($normalizedKey, $blocked, true) || str_contains($normalizedKey, 'secret') || str_contains($normalizedKey, 'password')) {
                continue;
            }

            $clean[$key] = is_array($value) ? self::sanitize($value) : $value;
        }

        return $clean;
    }
}
