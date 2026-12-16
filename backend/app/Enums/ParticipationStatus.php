<?php

namespace App\Enums;

enum ParticipationStatus: string
{
    case Unknown = 'unknown';
    case Registered = 'registered';
    case NotRegistered = 'not_registered';
    case PreviouslyRegistered = 'previously_registered';
    case NeedsVerification = 'needs_verification';

    public function label(): string
    {
        return match ($this) {
            self::Unknown => 'Belum diketahui',
            self::Registered => 'Terdaftar',
            self::NotRegistered => 'Tidak terdaftar',
            self::PreviouslyRegistered => 'Pernah terdaftar',
            self::NeedsVerification => 'Perlu verifikasi',
        };
    }
}
