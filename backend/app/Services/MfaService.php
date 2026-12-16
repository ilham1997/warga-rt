<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use PragmaRX\Google2FA\Google2FA;

class MfaService
{
    private Google2FA $google2fa;

    public function __construct(private readonly QrCodeService $qrCode)
    {
        $this->google2fa = new Google2FA;
    }

    public function generateSecret(): string
    {
        return $this->google2fa->generateSecretKey(32);
    }

    public function otpauthUrl(User $user, string $secret): string
    {
        return $this->google2fa->getQRCodeUrl(
            (string) config('app.name', 'WargaRT'),
            $user->email,
            $secret,
        );
    }

    public function qrDataUri(User $user, string $secret): string
    {
        return $this->qrCode->dataUri($this->otpauthUrl($user, $secret), 260);
    }

    public function verifyTotp(string $secret, string $code): bool
    {
        $code = preg_replace('/\s+/', '', $code) ?? '';

        if (! preg_match('/^\d{6}$/', $code)) {
            return false;
        }

        return $this->google2fa->verifyKey($secret, $code, 1);
    }

    /**
     * @return array<int, string>
     */
    public function generateRecoveryCodes(): array
    {
        return collect(range(1, 8))
            ->map(fn (): string => Str::upper(Str::random(5).'-'.Str::random(5)))
            ->all();
    }

    /**
     * @param  array<int, string>  $codes
     * @return array<int, string>
     */
    public function hashRecoveryCodes(array $codes): array
    {
        return array_map(fn (string $code): string => Hash::make($code), $codes);
    }

    public function verify(User $user, string $code): bool
    {
        $code = trim($code);

        if ($this->verifyTotp((string) $user->two_factor_secret, $code)) {
            return true;
        }

        $hashedCodes = $user->two_factor_recovery_codes ?? [];

        foreach ($hashedCodes as $index => $hashed) {
            if (Hash::check(Str::upper($code), $hashed)) {
                unset($hashedCodes[$index]);
                $user->forceFill(['two_factor_recovery_codes' => array_values($hashedCodes)])->save();

                return true;
            }
        }

        return false;
    }
}
