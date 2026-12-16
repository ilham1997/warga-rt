<?php

namespace App\Enums;

enum HouseholdStatus: string
{
    case Active = 'active';
    case Moved = 'moved';
    case Inactive = 'inactive';
    case NeedsVerification = 'needs_verification';

    public function label(): string
    {
        return match ($this) {
            self::Active => 'Aktif',
            self::Moved => 'Pindah',
            self::Inactive => 'Tidak aktif',
            self::NeedsVerification => 'Perlu verifikasi',
        };
    }
}
