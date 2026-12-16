<?php

namespace App\Support;

final class Masking
{
    public static function nik(?string $value): ?string
    {
        if ($value === null || strlen($value) < 4) {
            return $value;
        }

        return str_repeat('*', max(0, strlen($value) - 4)).substr($value, -4);
    }

    public static function kkNumber(?string $value): ?string
    {
        if ($value === null || strlen($value) < 4) {
            return $value;
        }

        return str_repeat('*', max(0, strlen($value) - 4)).substr($value, -4);
    }
}
