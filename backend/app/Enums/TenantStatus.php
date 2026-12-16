<?php

namespace App\Enums;

enum TenantStatus: string
{
    case Trial = 'trial';
    case PendingPayment = 'pending_payment';
    case Active = 'active';
    case PastDue = 'past_due';
    case Suspended = 'suspended';
    case Cancelled = 'cancelled';

    public function label(): string
    {
        return match ($this) {
            self::Trial => 'Masa uji coba',
            self::PendingPayment => 'Menunggu pembayaran',
            self::Active => 'Aktif',
            self::PastDue => 'Melewati jatuh tempo',
            self::Suspended => 'Ditangguhkan',
            self::Cancelled => 'Dibatalkan',
        };
    }

    public function isWritable(): bool
    {
        return in_array($this, [self::Trial, self::Active, self::PastDue], true);
    }
}
