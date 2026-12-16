<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class DataImportResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'kind' => $this->kind,
            'original_filename' => $this->original_filename,
            'status' => $this->status,
            'total_rows' => (int) $this->total_rows,
            'processed_rows' => (int) $this->processed_rows,
            'progress_percent' => $this->total_rows > 0
                ? (int) min(100, round(($this->processed_rows / $this->total_rows) * 100))
                : ($this->isFinished() ? 100 : 0),
            'summary' => $this->summary,
            'errors' => $this->errors ?? [],
            'warnings' => $this->warnings ?? [],
            'message' => $this->message,
            'started_at' => $this->started_at?->toIso8601String(),
            'completed_at' => $this->completed_at?->toIso8601String(),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
