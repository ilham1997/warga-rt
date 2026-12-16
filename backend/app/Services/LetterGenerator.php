<?php

namespace App\Services;

use App\Models\LetterRequest;
use App\Models\LetterTemplate;
use Dompdf\Dompdf;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use PhpOffice\PhpWord\IOFactory;
use PhpOffice\PhpWord\PhpWord;
use PhpOffice\PhpWord\Shared\Html;

class LetterGenerator
{
    public function __construct(
        private readonly TemplateRenderer $renderer,
        private readonly QrCodeService $qrCode,
    ) {}

    public function pdf(LetterRequest $letter): string
    {
        $dompdf = new Dompdf([
            'isRemoteEnabled' => false,
            'isHtml5ParserEnabled' => true,
            'defaultFont' => 'DejaVu Sans',
        ]);
        $dompdf->loadHtml($this->documentHtml($letter), 'UTF-8');
        $dompdf->setPaper('A4');
        $dompdf->render();

        return $dompdf->output();
    }

    public function docx(LetterRequest $letter): string
    {
        $phpWord = new PhpWord;
        $phpWord->setDefaultFontName('Arial');
        $phpWord->setDefaultFontSize(11);

        $section = $phpWord->addSection([
            'marginTop' => 900,
            'marginBottom' => 900,
            'marginLeft' => 1000,
            'marginRight' => 1000,
        ]);

        $html = $this->bodyHtml($letter, false);
        $html = str_replace('{{qrcode}}', '', $html);
        $html .= $this->signatureHtml($letter, null);
        Html::addHtml($section, $html, false, false);

        $qrTemp = tempnam(sys_get_temp_dir(), 'wargart-qr-');
        $png = $this->qrCode->png($this->verificationUrl($letter));
        file_put_contents($qrTemp, $png);

        $section->addTextBreak(1);
        $section->addText('Pindai QR untuk memverifikasi keaslian surat:', ['size' => 8, 'color' => '475569', 'italic' => true]);
        $section->addImage($qrTemp, [
            'width' => 90,
            'height' => 90,
            'alignment' => 'center',
        ]);

        $tempDocx = tempnam(sys_get_temp_dir(), 'wargart-docx-');
        IOFactory::createWriter($phpWord, 'Word2007')->save($tempDocx);

        $content = (string) file_get_contents($tempDocx);
        @unlink($tempDocx);
        @unlink($qrTemp);

        return $content;
    }

    private function documentHtml(LetterRequest $letter): string
    {
        $body = $this->bodyHtml($letter, true);
        $qrUrl = $this->qrCode->dataUri($this->verificationUrl($letter), 260);
        $signature = $this->signatureHtml($letter, $qrUrl);

        return '<!DOCTYPE html><html><head><meta charset="utf-8"><style>'
            .'@page { margin: 48px 54px; }'
            .'body { font-family: "DejaVu Sans", sans-serif; font-size: 11pt; line-height: 1.5; color: #111827; }'
            .'p { margin: 0 0 7px; } h1,h2,h3,h4 { margin: 0 0 7px; }'
            .'table { border-collapse: collapse; width: 100%; margin: 8px 0; }'
            .'td,th { border: 1px solid #cbd5e1; padding: 5px 7px; vertical-align: top; }'
            .'th { background: #f1f5f9; }'
            .'ul,ol { margin: 4px 0 8px 20px; padding: 0; }'
            .'blockquote { border-left: 3px solid #94a3b8; margin: 8px 0; padding-left: 12px; color: #334155; }'
            .'hr { border: 0; border-top: 1px solid #94a3b8; margin: 10px 0; }'
            .'.signature { margin-top: 28px; width: 100%; }'
            .'.signature td { border: 0; padding: 0; vertical-align: top; }'
            .'.signature .qr { width: 105px; text-align: center; }'
            .'.signature .qr img { width: 92px; height: 92px; }'
            .'.signature .qr small { display: block; font-size: 7.5pt; color: #475569; line-height: 1.25; }'
            .'</style></head><body>'
            .$body
            .$signature
            .'</body></html>';
    }

    private function bodyHtml(LetterRequest $letter, bool $includeQrImage): string
    {
        $letter->loadMissing(['tenant', 'resident.household', 'creator', 'signer']);

        $body = $letter->rendered_html;

        if ($body === null && $letter->letter_template_id) {
            $template = LetterTemplate::query()->find($letter->letter_template_id);
            $body = $template ? $this->renderer->render($letter, $template) : null;
        }

        $body ??= $this->defaultBodyHtml($letter);
        $body = HtmlSanitizer::clean($body);

        if ($includeQrImage) {
            $qrUrl = $this->qrCode->dataUri($this->verificationUrl($letter), 260);
            $body = str_replace('{{qrcode}}', '<div class="qr-inline"><img src="'.$qrUrl.'" width="92" height="92" alt="QR verifikasi"></div>', $body);
        } else {
            $body = str_replace('{{qrcode}}', '', $body);
        }

        return $body;
    }

    private function signatureHtml(LetterRequest $letter, ?string $qrUrl): string
    {
        $tenant = $letter->tenant;
        $date = $letter->letter_date
            ? Carbon::parse($letter->letter_date)->locale('id')->translatedFormat('d F Y')
            : now()->locale('id')->translatedFormat('d F Y');
        $signerName = $letter->signer?->name ?? $tenant?->head_name ?? $letter->creator?->name ?? 'Ketua RT';
        $place = $tenant?->city ?? $tenant?->village ?? '';

        return '<table class="signature"><tr>'
            .'<td style="width:34%; vertical-align:bottom;">'
            .($qrUrl ? '<div class="qr"><img src="'.$qrUrl.'" alt="QR verifikasi"><small>Pindai untuk verifikasi keaslian surat.</small></div>' : '')
            .'</td>'
            .'<td style="width:66%; text-align:right;">'
            .'<p>'.e($place).', '.e($date).'</p>'
            .'<p>Ketua RT '.e((string) $tenant?->rt_number).' / RW '.e((string) $tenant?->rw_number).'</p>'
            .'<p style="height:40px;"></p>'
            .'<p><strong>'.e($signerName).'</strong></p>'
            .'</td></tr></table>';
    }

    private function defaultBodyHtml(LetterRequest $letter): string
    {
        $tenant = $letter->tenant;
        $resident = $letter->resident;
        $household = $resident?->household;
        $address = collect([
            $tenant?->secretariat_address,
            $tenant?->village,
            $tenant?->district,
            $tenant?->city,
            $tenant?->province,
        ])->filter()->implode(', ');
        $date = $letter->letter_date
            ? Carbon::parse($letter->letter_date)->locale('id')->translatedFormat('d F Y')
            : '-';
        $details = $letter->details ?? [];
        $detailLabels = [
            'nama_usaha' => 'Nama usaha',
            'alamat_usaha' => 'Alamat usaha',
            'nama_sekolah' => 'Nama sekolah',
            'tujuan_instansi' => 'Tujuan instansi',
            'keterangan' => 'Keterangan',
        ];

        $html = '<div style="text-align:center;"><h2>'.e((string) $tenant?->name).'</h2>'
            .'<p>'.e($address).'</p>';
        if ($tenant?->contact_phone) {
            $html .= '<p>Kontak: '.e($tenant->contact_phone).'</p>';
        }
        $html .= '</div><hr><h3 style="text-align:center;">'.e(strtoupper($letter->typeLabel())).'</h3>'
            .'<p style="text-align:center;">Nomor: '.e($letter->letter_number).'</p>'
            .'<p>Yang bertanda tangan di bawah ini, Ketua RT '.e((string) $tenant?->rt_number).' / RW '.e((string) $tenant?->rw_number).' '.e((string) $tenant?->village).', '.e((string) $tenant?->district).', '.e((string) $tenant?->city).', menerangkan bahwa:</p>'
            .'<table>'
            .'<tr><td style="width:28%;">Nama</td><td>'.e($resident?->full_name ?? '-').'</td></tr>'
            .'<tr><td>NIK</td><td>'.e($resident?->nik ?? '-').'</td></tr>'
            .'<tr><td>Nomor KK</td><td>'.e($household?->kk_number ?? '-').'</td></tr>'
            .'<tr><td>Tempat / tanggal lahir</td><td>'.e(trim(($resident?->birth_place ?? '-').' / '.($resident?->birth_date?->locale('id')->translatedFormat('d F Y') ?? '-'))).'</td></tr>'
            .'<tr><td>Jenis kelamin</td><td>'.e($resident?->gender === 'L' ? 'Laki-laki' : 'Perempuan').'</td></tr>'
            .'<tr><td>Hubungan keluarga</td><td>'.e(str_replace('_', ' ', (string) $resident?->relationship)).'</td></tr>'
            .'<tr><td>Pekerjaan</td><td>'.e($resident?->occupation ?? '-').'</td></tr>'
            .'<tr><td>Alamat</td><td>'.e($household?->address ?? '-').'</td></tr>'
            .'</table>'
            .'<p>Adalah benar warga yang berdomisili di lingkungan RT '.e((string) $tenant?->rt_number).' / RW '.e((string) $tenant?->rw_number).' '.e((string) $tenant?->village).', '.e((string) $tenant?->district).', '.e((string) $tenant?->city).'.</p>';

        if ($letter->recipient) {
            $html .= '<p><strong>Kepada Yth. '.e($letter->recipient).'</strong></p>';
        }

        $html .= '<p>Surat pengantar ini dibuat untuk keperluan:</p><p>'.nl2br(e($letter->purpose)).'</p>';

        foreach ($details as $key => $value) {
            if ($value !== null && $value !== '') {
                $html .= '<p><strong>'.e($detailLabels[$key] ?? Str::headline((string) $key)).':</strong> '.e((string) $value).'</p>';
            }
        }

        $html .= '<p>Demikian surat pengantar ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.</p>';

        return $html;
    }

    private function verificationUrl(LetterRequest $letter): string
    {
        if (! $letter->verification_token) {
            $letter->forceFill([
                'verification_token' => Str::random(48),
                'signed_at' => $letter->signed_at ?? now(),
                'signed_by' => $letter->signed_by ?? $letter->created_by,
            ])->save();
            $letter->refresh();
        }

        return rtrim((string) config('app.frontend_url'), '/').'/verify/letters/'.$letter->verification_token;
    }
}
