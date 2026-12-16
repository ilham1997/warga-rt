<?php

namespace App\Enums;

enum VerificationStatus: string
{
    case Unverified = 'unverified';
    case VerifiedInternal = 'verified_internal';
    case NeedsUpdate = 'needs_update';

    public function label(): string
    {
        return match ($this) {
            self::Unverified => 'Belum diverifikasi',
            self::VerifiedInternal => 'Terverifikasi internal',
            self::NeedsUpdate => 'Perlu pembaruan',
        };
    }
}
