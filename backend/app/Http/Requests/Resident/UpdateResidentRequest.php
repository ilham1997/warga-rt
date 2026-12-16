<?php

namespace App\Http\Requests\Resident;

use App\Enums\ResidentStatus;
use App\Support\TenantContext;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateResidentRequest extends FormRequest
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
            'nik' => TenantContext::can('sensitive.view')
                ? ['required', 'regex:/^\d{16}$/']
                : ['nullable', 'string', 'max:255'],
            'full_name' => ['required', 'string', 'max:150'],
            'gender' => ['required', Rule::in(['L', 'P'])],
            'birth_place' => ['nullable', 'string', 'max:120'],
            'birth_date' => ['nullable', 'date', 'before:today'],
            'relationship' => ['required', Rule::in([
                'kepala_keluarga',
                'istri_suami',
                'anak',
                'menantu',
                'cucu',
                'orang_tua',
                'famili_lain',
                'lainnya',
            ])],
            'is_head_of_family' => ['boolean'],
            'marital_status' => ['nullable', Rule::in(['belum_kawin', 'kawin', 'cerai_hidup', 'cerai_mati'])],
            'religion' => ['nullable', 'string', 'max:30'],
            'citizenship' => ['nullable', 'string', 'max:30'],
            'education' => ['nullable', 'string', 'max:50'],
            'occupation' => ['nullable', 'string', 'max:100'],
            'father_name' => ['nullable', 'string', 'max:150'],
            'mother_name' => ['nullable', 'string', 'max:150'],
            'life_status' => ['required', Rule::in(['alive', 'deceased'])],
            'domicile_status' => ['required', Rule::in(['tetap', 'kontrak', 'lainnya'])],
            'housing_status' => ['nullable', Rule::in(['milik', 'sewa', 'kontrak', 'lainnya'])],
            'phone' => ['nullable', 'string', 'max:30'],
            'moved_in_at' => ['nullable', 'date'],
            'status' => ['required', Rule::enum(ResidentStatus::class)],
            'notes' => ['nullable', 'string', 'max:2000'],
        ];
    }

    public function messages(): array
    {
        return [
            'nik.regex' => 'NIK harus terdiri dari 16 digit angka.',
            'nik.unique' => 'NIK sudah terdaftar pada RT ini.',
        ];
    }
}
