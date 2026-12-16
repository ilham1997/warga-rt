<?php

namespace App\Services;

use App\Models\LetterRequest;
use App\Models\LetterTemplate;
use App\Models\Resident;
use App\Models\User;
use App\Support\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class LetterService
{
    public function __construct(private readonly TemplateRenderer $renderer) {}

    /**
     * @param  array<string, mixed>  $data
     */
    public function create(Resident $resident, array $data, User $actor, ?LetterTemplate $template = null): LetterRequest
    {
        $resident->loadMissing('household');

        return DB::transaction(function () use ($resident, $data, $actor, $template): LetterRequest {
            $letterDate = Carbon::parse($data['letter_date']);
            $letter = LetterRequest::create([
                'tenant_id' => TenantContext::id(),
                'household_id' => $resident->household_id,
                'resident_id' => $resident->id,
                'letter_template_id' => $template?->id,
                'letter_number' => $this->nextLetterNumber($letterDate),
                'letter_type' => $data['letter_type'],
                'recipient' => $data['recipient'] ?? null,
                'purpose' => $data['purpose'],
                'details' => $data['details'] ?? null,
                'letter_date' => $letterDate,
                'status' => 'generated',
                'verification_token' => Str::random(48),
                'signed_at' => now(),
                'signed_by' => $actor->id,
                'created_by' => $actor->id,
            ]);

            $letter->load(['tenant', 'resident.household', 'creator', 'signer']);

            if ($template !== null) {
                $letter->update([
                    'rendered_html' => $this->renderer->render($letter, $template),
                ]);
            }

            return $letter->fresh(['tenant', 'resident.household', 'creator', 'signer']);
        });
    }

    private function nextLetterNumber(Carbon $letterDate): string
    {
        $tenant = TenantContext::tenant();
        $year = $letterDate->year;
        $count = LetterRequest::query()->whereYear('letter_date', $year)->count() + 1;

        do {
            $number = sprintf('%03d/RT%s/RW%s/%d', $count, $tenant->rt_number, $tenant->rw_number, $year);
            $count++;
        } while (LetterRequest::query()->where('letter_number', $number)->exists());

        return $number;
    }
}
