<?php

namespace App\Http\Requests\Auth;

use App\Enums\BillingInterval;
use App\Enums\PurchaseType;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class RegisterTenantRequest extends FormRequest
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
            'tenant_name' => ['required', 'string', 'max:120'],
            'rt_number' => ['required', 'string', 'max:10'],
            'rw_number' => ['required', 'string', 'max:10'],
            'province_code' => ['required', 'string', Rule::exists('regions_provinces', 'code')],
            'regency_code' => [
                'required',
                'string',
                Rule::exists('regions_regencies', 'code')
                    ->where(fn ($query) => $query->where('province_code', $this->input('province_code'))),
            ],
            'district_code' => [
                'required',
                'string',
                Rule::exists('regions_districts', 'code')
                    ->where(fn ($query) => $query->where('regency_code', $this->input('regency_code'))),
            ],
            'village_code' => [
                'required',
                'string',
                Rule::exists('regions_villages', 'code')
                    ->where(fn ($query) => $query->where('district_code', $this->input('district_code'))),
            ],
            'postal_code' => ['nullable', 'string', 'max:10'],
            'secretariat_address' => ['nullable', 'string', 'max:500'],
            'head_name' => ['nullable', 'string', 'max:120'],
            'contact_phone' => ['nullable', 'string', 'max:30'],
            'owner_name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'max:190', 'unique:users,email'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
            'plan_code' => ['required', 'string', Rule::exists('plans', 'code')->where('is_active', true)],
            'purchase_type' => ['required', Rule::enum(PurchaseType::class)],
            'billing_interval' => ['nullable', Rule::enum(BillingInterval::class)],
            'privacy_accepted' => ['required', 'accepted'],
        ];
    }

    public function messages(): array
    {
        return [
            'province_code.required' => 'Pilih provinsi sesuai data Kemendagri.',
            'province_code.exists' => 'Kode provinsi tidak valid.',
            'regency_code.required' => 'Pilih kabupaten/kota.',
            'regency_code.exists' => 'Kabupaten/kota tidak sesuai dengan provinsi yang dipilih.',
            'district_code.required' => 'Pilih kecamatan.',
            'district_code.exists' => 'Kecamatan tidak sesuai dengan kabupaten/kota yang dipilih.',
            'village_code.required' => 'Pilih desa/kelurahan.',
            'village_code.exists' => 'Desa/kelurahan tidak sesuai dengan kecamatan yang dipilih.',
        ];
    }
}
