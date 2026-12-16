<?php

namespace App\Http\Requests\Letter;

use App\Models\LetterRequest;
use App\Support\TenantContext;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreLetterRequest extends FormRequest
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
            'resident_id' => [
                'required',
                Rule::exists('residents', 'id')
                    ->where(fn ($query) => $query->where('tenant_id', TenantContext::id())),
            ],
            'letter_type' => ['required', Rule::in(array_keys(LetterRequest::TYPES))],
            'letter_template_id' => [
                'nullable',
                Rule::exists('letter_templates', 'id')
                    ->where(fn ($query) => $query->where('tenant_id', TenantContext::id())->where('is_active', true)),
            ],
            'recipient' => ['nullable', 'string', 'max:255'],
            'purpose' => ['required', 'string', 'max:2000'],
            'letter_date' => ['required', 'date'],
            'details' => ['nullable', 'array'],
            'details.*' => ['nullable', 'string', 'max:1000'],
        ];
    }
}
