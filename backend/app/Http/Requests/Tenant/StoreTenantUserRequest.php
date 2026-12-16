<?php

namespace App\Http\Requests\Tenant;

use App\Enums\TenantRole;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreTenantUserRequest extends FormRequest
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
            'email' => ['required', 'email', 'max:190'],
            'password' => ['nullable', 'string', 'min:8'],
            'role' => ['required', Rule::in([
                TenantRole::Admin->value,
                TenantRole::Treasurer->value,
                TenantRole::DataOfficer->value,
                TenantRole::Viewer->value,
            ])],
            'roles' => ['nullable', 'array'],
            'roles.*' => ['string', Rule::in([
                TenantRole::Admin->value,
                TenantRole::Treasurer->value,
                TenantRole::DataOfficer->value,
                TenantRole::Viewer->value,
            ])],
            'social_access' => ['boolean'],
        ];
    }
}
