<?php

namespace App\Enums;

enum ContributionPaymentStatus: string
{
    case Valid = 'valid';
    case Cancelled = 'cancelled';

    public function label(): string
    {
        return match ($this) {
            self::Valid => 'Sah',
            self::Cancelled => 'Dibatalkan',
        };
    }
}
