<?php

namespace App\Http\Requests\Contribution;

use App\Enums\BillingFrequency;
use App\Enums\BillingUnit;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateContributionTypeRequest extends FormRequest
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
            'name' => ['required', 'string', 'max:120'],
            'description' => ['nullable', 'string', 'max:1000'],
            'default_amount' => ['required', 'numeric', 'min:0', 'max:999999999999'],
            'billing_unit' => ['required', Rule::enum(BillingUnit::class)],
            'frequency' => ['required', Rule::enum(BillingFrequency::class)],
            'due_day' => ['nullable', 'integer', 'min:1', 'max:31'],
            'is_active' => ['boolean'],
        ];
    }
}
