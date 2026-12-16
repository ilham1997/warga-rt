<?php

namespace App\Http\Requests\Social;

use App\Enums\ParticipationStatus;
use App\Enums\VerificationStatus;
use App\Support\TenantContext;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdatePkhRecordRequest extends FormRequest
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
            'participation_status' => ['required', Rule::enum(ParticipationStatus::class)],
            'reference_number' => ['nullable', 'string', 'max:120'],
            'start_date' => ['nullable', 'date'],
            'end_date' => ['nullable', 'date', 'after_or_equal:start_date'],
            'source' => ['required', 'string', 'max:255'],
            'verified_at' => ['required', 'date'],
            'verification_status' => ['required', Rule::enum(VerificationStatus::class)],
            'notes' => ['nullable', 'string', 'max:2000'],
        ];
    }
}
