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
    'letter_template_id',
    'letter_number',
    'letter_type',
    'recipient',
    'purpose',
    'details',
    'rendered_html',
    'letter_date',
    'status',
    'verification_token',
    'signed_at',
    'signed_by',
    'created_by',
])]
class LetterRequest extends Model
{
    use BelongsToTenant, HasUlids;

    public const TYPES = [
        'domisili' => 'Surat Pengantar Domisili',
        'usaha' => 'Surat Pengantar Usaha',
        'tidak_mampu' => 'Surat Pengantar Keterangan Sosial',
        'pengantar_umum' => 'Surat Pengantar Umum',
        'lainnya' => 'Surat Pengantar Lainnya',
    ];

    protected function casts(): array
    {
        return [
            'details' => 'array',
            'letter_date' => 'date',
            'signed_at' => 'datetime',
        ];
    }

    public function template(): BelongsTo
    {
        return $this->belongsTo(LetterTemplate::class, 'letter_template_id');
    }

    public function signer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'signed_by');
    }

    public function household(): BelongsTo
    {
        return $this->belongsTo(Household::class);
    }

    public function resident(): BelongsTo
    {
        return $this->belongsTo(Resident::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function typeLabel(): string
    {
        return self::TYPES[$this->letter_type] ?? 'Surat Pengantar';
    }
}
