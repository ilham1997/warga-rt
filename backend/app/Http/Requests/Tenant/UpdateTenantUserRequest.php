<?php

namespace App\Http\Requests\Tenant;

use App\Enums\MembershipStatus;
use App\Enums\TenantRole;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateTenantUserRequest extends FormRequest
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
            'name' => ['sometimes', 'required', 'string', 'max:120'],
            'role' => ['sometimes', 'required', Rule::in([
                TenantRole::Admin->value,
                TenantRole::Treasurer->value,
                TenantRole::DataOfficer->value,
                TenantRole::Viewer->value,
            ])],
            'roles' => ['sometimes', 'array', 'min:1'],
            'roles.*' => ['string', Rule::in([
                TenantRole::Admin->value,
                TenantRole::Treasurer->value,
                TenantRole::DataOfficer->value,
                TenantRole::Viewer->value,
            ])],
            'status' => ['sometimes', 'required', Rule::enum(MembershipStatus::class)],
            'social_access' => ['sometimes', 'boolean'],
            'password' => ['sometimes', 'nullable', 'string', 'min:8'],
        ];
    }
}
