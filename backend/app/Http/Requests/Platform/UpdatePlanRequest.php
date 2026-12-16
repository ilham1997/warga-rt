<?php

namespace App\Http\Requests\Platform;

use App\Enums\BillingInterval;
use App\Enums\PurchaseType;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdatePlanRequest extends FormRequest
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
            'code' => [
                'required',
                'string',
                'max:60',
                Rule::unique('plans', 'code')->ignore($this->route('plan')),
            ],
            'description' => ['nullable', 'string', 'max:1000'],
            'is_active' => ['boolean'],
            'prices' => ['required', 'array', 'min:1'],
            'prices.*.purchase_type' => ['required', Rule::enum(PurchaseType::class)],
            'prices.*.billing_interval' => ['nullable', Rule::enum(BillingInterval::class)],
            'prices.*.price' => ['required', 'numeric', 'min:0'],
            'prices.*.currency' => ['nullable', 'string', 'size:3'],
            'prices.*.duration_days' => ['nullable', 'integer', 'min:1'],
            'prices.*.is_active' => ['boolean'],
            'features' => ['nullable', 'array'],
            'features.*.feature_key' => ['required', 'string', 'max:80'],
            'features.*.value' => ['required', 'string', 'max:255'],
        ];
    }
}
