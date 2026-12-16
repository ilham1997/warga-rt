<?php

namespace App\Enums;

enum PlatformPaymentStatus: string
{
    case Pending = 'pending';
    case Paid = 'paid';
    case Failed = 'failed';
    case Refunded = 'refunded';
    case PartiallyRefunded = 'partially_refunded';

    public function label(): string
    {
        return match ($this) {
            self::Pending => 'Menunggu',
            self::Paid => 'Berhasil',
            self::Failed => 'Gagal',
            self::Refunded => 'Dikembalikan',
            self::PartiallyRefunded => 'Dikembalikan sebagian',
        };
    }
}
