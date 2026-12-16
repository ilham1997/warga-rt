<?php

namespace App\Enums;

enum BillingFrequency: string
{
    case Monthly = 'monthly';
    case Yearly = 'yearly';
    case Once = 'once';
    case Custom = 'custom';

    public function label(): string
    {
        return match ($this) {
            self::Monthly => 'Bulanan',
            self::Yearly => 'Tahunan',
            self::Once => 'Sekali',
            self::Custom => 'Periode khusus',
        };
    }
}
