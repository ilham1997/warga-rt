<?php

namespace App\Http\Requests\Contribution;

use App\Support\TenantContext;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class GenerateBillsRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'contribution_type_id' => [
                'required',
                Rule::exists('contribution_types', 'id')
                    ->where(fn ($query) => $query->where('tenant_id', TenantContext::id())),
            ],
            'period' => ['required', 'regex:/^\d{4}-(0[1-9]|1[0-2])$/'],
            'due_date' => ['nullable', 'date'],
            'household_ids' => ['nullable', 'array'],
            'household_ids.*' => [
                'ulid',
                Rule::exists('households', 'id')
                    ->where(fn ($query) => $query->where('tenant_id', TenantContext::id())),
            ],
        ];
    }
}
