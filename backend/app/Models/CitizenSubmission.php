<?php

namespace App\Models;

use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'tenant_id',
    'household_id',
    'resident_id',
    'type',
    'subject',
    'message',
    'status',
    'priority',
    'response',
    'handled_by',
    'handled_at',
])]
class CitizenSubmission extends Model
{
    use BelongsToTenant, HasUlids;

    public const TYPES = [
        'critique' => 'Kritik',
        'suggestion' => 'Saran',
        'complaint' => 'Aduan',
        'panic' => 'Panic Button',
    ];

    public const STATUSES = [
        'new' => 'Baru',
        'in_progress' => 'Diproses',
        'resolved' => 'Selesai',
        'closed' => 'Ditutup',
    ];

    protected function casts(): array
    {
        return [
            'handled_at' => 'datetime',
        ];
    }

    public function household(): BelongsTo
    {
        return $this->belongsTo(Household::class);
    }

    public function resident(): BelongsTo
    {
        return $this->belongsTo(Resident::class);
    }

    public function handler(): BelongsTo
    {
        return $this->belongsTo(User::class, 'handled_by');
    }
}
