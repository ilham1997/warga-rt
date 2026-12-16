<?php

namespace App\Http\Requests\Household;

use App\Enums\HouseholdStatus;
use App\Rules\UniqueEncryptedValue;
use App\Support\TenantContext;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateHouseholdRequest extends FormRequest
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
            'kk_number' => TenantContext::can('sensitive.view')
                ? [
                    'required',
                    'regex:/^\d{16}$/',
                    new UniqueEncryptedValue('households', 'kk_hash', TenantContext::id(), (string) $this->route('household')?->getKey(), 'Nomor KK sudah terdaftar pada RT ini.'),
                ]
                : ['nullable', 'string', 'max:255'],
            'address' => ['required', 'string', 'max:1000'],
            'latitude' => ['nullable', 'numeric', 'between:-90,90'],
            'longitude' => ['nullable', 'numeric', 'between:-180,180'],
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
            'kk_issued_at' => ['nullable', 'date'],
            'status' => ['required', Rule::enum(HouseholdStatus::class)],
            'notes' => ['nullable', 'string', 'max:2000'],
        ];
    }

    public function messages(): array
    {
        return [
            'kk_number.regex' => 'Nomor KK harus terdiri dari 16 digit angka.',
            'kk_number.unique' => 'Nomor KK sudah terdaftar pada RT ini.',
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
