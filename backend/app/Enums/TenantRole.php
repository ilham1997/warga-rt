<?php

namespace App\Enums;

enum TenantRole: string
{
    case Owner = 'owner';
    case Admin = 'admin';
    case Treasurer = 'treasurer';
    case DataOfficer = 'data_officer';
    case Viewer = 'viewer';
    case Resident = 'resident';

    public function label(): string
    {
        return match ($this) {
            self::Owner => 'Pemilik / Ketua RT',
            self::Admin => 'Admin RT',
            self::Treasurer => 'Bendahara',
            self::DataOfficer => 'Petugas Pendataan',
            self::Viewer => 'Viewer / Pengurus',
            self::Resident => 'Warga',
        };
    }
}
