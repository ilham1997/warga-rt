<?php

namespace App\Models;

use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'tenant_id',
    'reported_by',
    'title',
    'severity',
    'status',
    'description',
    'occurred_at',
    'remediation_notes',
    'handled_by',
    'resolved_at',
    'notified_at',
])]
class PrivacyIncident extends Model
{
    use BelongsToTenant, HasUlids;

    public const SEVERITIES = [
        'low' => 'Rendah',
        'medium' => 'Sedang',
        'high' => 'Tinggi',
        'critical' => 'Kritis',
    ];

    public const STATUSES = [
        'open' => 'Terbuka',
        'investigating' => 'Investigasi',
        'contained' => 'Terbatas',
        'resolved' => 'Selesai',
    ];

    protected function casts(): array
    {
        return [
            'occurred_at' => 'datetime',
            'resolved_at' => 'datetime',
            'notified_at' => 'datetime',
        ];
    }

    public function reporter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reported_by');
    }

    public function handler(): BelongsTo
    {
        return $this->belongsTo(User::class, 'handled_by');
    }
}
