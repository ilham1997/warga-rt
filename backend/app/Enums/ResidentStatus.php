<?php

namespace App\Enums;

enum ResidentStatus: string
{
    case Active = 'active';
    case Moved = 'moved';
    case Deceased = 'deceased';
    case NeedsVerification = 'needs_verification';

    public function label(): string
    {
        return match ($this) {
            self::Active => 'Aktif',
            self::Moved => 'Pindah',
            self::Deceased => 'Meninggal',
            self::NeedsVerification => 'Perlu verifikasi',
        };
    }
}
