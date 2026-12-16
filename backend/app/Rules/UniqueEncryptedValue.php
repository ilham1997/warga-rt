<?php

namespace App\Rules;

use App\Support\SensitiveData;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Support\Facades\DB;

class UniqueEncryptedValue implements ValidationRule
{
    public function __construct(
        private readonly string $table,
        private readonly string $hashColumn,
        private readonly ?string $tenantId = null,
        private readonly ?string $ignoreId = null,
        private readonly string $message = 'Nilai ini sudah terdaftar.',
    ) {}

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (! is_string($value) || $value === '') {
            return;
        }

        $query = DB::table($this->table)->where($this->hashColumn, SensitiveData::hash($value));

        if ($this->tenantId !== null) {
            $query->where('tenant_id', $this->tenantId);
        }

        if ($this->ignoreId !== null) {
            $query->where('id', '!=', $this->ignoreId);
        }

        if ($query->exists()) {
            $fail($this->message);
        }
    }
}
