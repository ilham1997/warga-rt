<?php

namespace App\Http\Requests\Social;

use App\Enums\VerificationStatus;
use App\Support\TenantContext;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateSocialAssessmentRequest extends FormRequest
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
            'decile' => ['nullable', 'integer', 'min:1', 'max:10'],
            'source' => ['required', 'string', 'max:255'],
            'assessed_at' => ['required', 'date'],
            'verification_status' => ['required', Rule::enum(VerificationStatus::class)],
            'notes' => ['nullable', 'string', 'max:2000'],
        ];
    }
}
