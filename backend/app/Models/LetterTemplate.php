<?php

namespace App\Models;

use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'tenant_id',
    'name',
    'category',
    'content',
    'is_active',
    'created_by',
])]
class LetterTemplate extends Model
{
    use BelongsToTenant, HasUlids;

    public const CATEGORIES = [
        'domisili' => 'Domisili',
        'usaha' => 'Usaha',
        'sosial' => 'Keterangan Sosial',
        'umum' => 'Pengantar Umum',
        'lainnya' => 'Lainnya',
    ];

    protected function casts(): array
    {
        return [
            'is_active' => 'boolean',
        ];
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
