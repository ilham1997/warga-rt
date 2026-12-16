<?php

namespace App\Enums;

enum PurchaseType: string
{
    case Subscription = 'subscription';
    case Lifetime = 'lifetime';
    case Trial = 'trial';

    public function label(): string
    {
        return match ($this) {
            self::Subscription => 'Langganan',
            self::Lifetime => 'Jual lepas',
            self::Trial => 'Uji coba',
        };
    }
}
