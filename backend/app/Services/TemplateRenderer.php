<?php

namespace App\Services;

use App\Models\LetterRequest;
use App\Models\LetterTemplate;
use Illuminate\Support\Carbon;

class TemplateRenderer
{
    /**
     * @return array<string, string>
     */
    public function values(LetterRequest $letter): array
    {
        $letter->loadMissing(['tenant', 'resident.household', 'creator', 'signer']);

        $tenant = $letter->tenant;
        $resident = $letter->resident;
        $household = $resident?->household;
        $letterDate = $letter->letter_date
            ? Carbon::parse($letter->letter_date)->locale('id')->translatedFormat('d F Y')
            : '-';

        return [
            'nama' => e($resident?->full_name ?? ''),
            'nik' => e($resident?->nik ?? ''),
            'kk' => e($household?->kk_number ?? ''),
            'nomor_kk' => e($household?->kk_number ?? ''),
            'alamat' => e($household?->address ?? ''),
            'rt' => e($tenant?->rt_number ?? ''),
            'rw' => e($tenant?->rw_number ?? ''),
            'desa' => e($tenant?->village ?? ''),
            'kelurahan' => e($tenant?->village ?? ''),
            'kecamatan' => e($tenant?->district ?? ''),
            'kota' => e($tenant?->city ?? ''),
            'kabupaten' => e($tenant?->city ?? ''),
            'provinsi' => e($tenant?->province ?? ''),
            'tempat_lahir' => e($resident?->birth_place ?? ''),
            'tanggal_lahir' => $resident?->birth_date
                ? e(Carbon::parse($resident->birth_date)->locale('id')->translatedFormat('d F Y'))
                : '',
            'jenis_kelamin' => $resident?->gender === 'L' ? 'Laki-laki' : 'Perempuan',
            'hubungan' => e(str_replace('_', ' ', (string) $resident?->relationship)),
            'pekerjaan' => e($resident?->occupation ?? ''),
            'agama' => e($resident?->religion ?? ''),
            'keperluan' => e($letter->purpose ?? ''),
            'tujuan' => e($letter->recipient ?? ''),
            'nomor_surat' => e($letter->letter_number ?? ''),
            'tanggal_surat' => e($letterDate),
            'nama_ketua' => e($letter->signer?->name ?? $tenant?->head_name ?? $letter->creator?->name ?? ''),
            'jabatan_ketua' => e('Ketua RT '.($tenant?->rt_number ?? '')),
        ];
    }

    public function render(LetterRequest $letter, ?LetterTemplate $template = null, ?string $fallback = null): string
    {
        $content = $template?->content ?? $fallback ?? $letter->rendered_html ?? '';

        foreach ($this->values($letter) as $key => $value) {
            $content = str_replace(
                ['{{'.$key.'}}', '{{ '.$key.' }}'],
                (string) $value,
                $content,
            );
        }

        return HtmlSanitizer::clean($content);
    }
}
