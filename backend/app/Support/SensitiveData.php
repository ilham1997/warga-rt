<?php

namespace App\Support;

use Illuminate\Support\Facades\Crypt;

final class SensitiveData
{
    public static function hash(?string $value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }

        return hash_hmac('sha256', $value, (string) config('app.key'));
    }

    public static function last4(?string $value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }

        return substr($value, -4);
    }

    public static function encrypt(?string $value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }

        return Crypt::encryptString($value);
    }

    public static function decrypt(?string $value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }

        try {
            return Crypt::decryptString($value);
        } catch (\Throwable) {
            return null;
        }
    }
}
