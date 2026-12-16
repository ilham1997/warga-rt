<?php

namespace App\Services;

use Endroid\QrCode\Builder\Builder;
use Endroid\QrCode\Encoding\Encoding;
use Endroid\QrCode\ErrorCorrectionLevel;
use Endroid\QrCode\Writer\PngWriter;

class QrCodeService
{
    public function png(string $content, int $size = 220): string
    {
        return (new Builder(
            writer: new PngWriter,
            data: $content,
            encoding: new Encoding('UTF-8'),
            errorCorrectionLevel: ErrorCorrectionLevel::Medium,
            size: $size,
            margin: 8,
        ))->build()->getString();
    }

    public function dataUri(string $content, int $size = 220): string
    {
        return 'data:image/png;base64,'.base64_encode($this->png($content, $size));
    }
}
