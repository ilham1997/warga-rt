<?php

namespace App\Enums;

enum BillingUnit: string
{
    case Household = 'household';
    case Resident = 'resident';

    public function label(): string
    {
        return match ($this) {
            self::Household => 'Per KK',
            self::Resident => 'Per warga',
        };
    }
}
