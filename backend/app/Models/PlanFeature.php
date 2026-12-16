<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable(['plan_id', 'feature_key', 'value'])]
class PlanFeature extends Model
{
    use HasUlids;

    public function plan(): BelongsTo
    {
        return $this->belongsTo(Plan::class);
    }
}
