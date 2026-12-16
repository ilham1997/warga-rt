<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class AppReleaseResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'version' => $this->version,
            'original_filename' => $this->original_filename,
            'file_size' => (int) $this->file_size,
            'checksum' => $this->checksum,
            'release_notes' => $this->release_notes,
            'published_at' => $this->published_at?->toIso8601String(),
            'uploaded_by' => $this->whenLoaded('uploadedBy', fn () => $this->uploadedBy ? [
                'id' => $this->uploadedBy->id,
                'name' => $this->uploadedBy->name,
            ] : null),
            'download_url' => '/app-releases/'.$this->id.'/download',
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
