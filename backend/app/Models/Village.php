<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Village extends Model
{
    public $timestamps = false;

    public $incrementing = false;

    protected $table = 'regions_villages';

    protected $primaryKey = 'code';

    protected $keyType = 'string';

    protected $fillable = ['code', 'district_code', 'name'];

    public function district(): BelongsTo
    {
        return $this->belongsTo(District::class, 'district_code', 'code');
    }
}
