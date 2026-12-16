<?php

namespace App\Models;

use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'tenant_id',
    'requested_by',
    'resident_id',
    'type',
    'status',
    'description',
    'resolution_notes',
    'handled_by',
    'resolved_at',
    'due_at',
    'identity_verified_at',
    'identity_verified_by',
])]
class PrivacyRequest extends Model
{
    use BelongsToTenant, HasUlids;

    public const TYPES = [
        'access' => 'Akses data',
        'correction' => 'Koreksi data',
        'deletion' => 'Penghapusan data',
        'objection' => 'Keberatan pemrosesan',
        'withdrawal' => 'Penarikan persetujuan',
    ];

    public const STATUSES = [
        'open' => 'Terbuka',
        'in_progress' => 'Diproses',
        'completed' => 'Selesai',
        'rejected' => 'Ditolak',
    ];

    protected function casts(): array
    {
        return [
            'resolved_at' => 'datetime',
            'due_at' => 'datetime',
            'identity_verified_at' => 'datetime',
        ];
    }

    public function requester(): BelongsTo
    {
        return $this->belongsTo(User::class, 'requested_by');
    }

    public function handler(): BelongsTo
    {
        return $this->belongsTo(User::class, 'handled_by');
    }
}
