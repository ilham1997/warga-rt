<?php

namespace App\Http\Requests\Contribution;

use App\Support\TenantContext;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreBillRequest extends FormRequest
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
            'household_id' => [
                'required',
                Rule::exists('households', 'id')
                    ->where(fn ($query) => $query->where('tenant_id', TenantContext::id())),
            ],
            'resident_id' => [
                'nullable',
                Rule::exists('residents', 'id')
                    ->where(fn ($query) => $query->where('tenant_id', TenantContext::id())),
            ],
            'period' => ['required', 'regex:/^\d{4}-(0[1-9]|1[0-2])$/'],
            'amount' => ['required', 'numeric', 'min:0', 'max:999999999999'],
            'adjustment' => ['nullable', 'numeric', 'min:-999999999999', 'max:999999999999'],
            'due_date' => ['required', 'date'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ];
    }
}
