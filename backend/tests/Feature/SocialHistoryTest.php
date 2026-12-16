<?php

namespace Tests\Feature;

use App\Models\PkhRecord;
use App\Models\SocialAssessment;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SocialHistoryTest extends TestCase
{
    use RefreshDatabase, TenantFixtures;

    public function test_social_assessment_revision_preserves_previous_record(): void
    {
        [$owner] = $this->createTenantWithUser('owner', true);

        $household = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload('3273010101997777'))
            ->assertCreated()
            ->json('household');

        $original = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/social-assessments', [
                'household_id' => $household['id'],
                'decile' => 4,
                'source' => 'Musyawarah warga',
                'assessed_at' => '2026-12-01',
                'verification_status' => 'unverified',
            ])
            ->assertCreated()
            ->json('assessment');

        $revision = $this->actingAs($owner, 'sanctum')
            ->putJson('/api/v1/social-assessments/'.$original['id'], [
                'household_id' => $household['id'],
                'decile' => 5,
                'source' => 'Verifikasi ulang',
                'assessed_at' => '2026-12-10',
                'verification_status' => 'verified_internal',
            ])
            ->assertOk()
            ->json('assessment');

        $this->assertNotSame($original['id'], $revision['id']);
        $this->assertDatabaseHas('social_assessments', [
            'id' => $original['id'],
            'decile' => 4,
        ]);
        $this->assertSame(2, SocialAssessment::query()->count());
    }

    public function test_pkh_revision_preserves_previous_record(): void
    {
        [$owner] = $this->createTenantWithUser('owner', true);

        $household = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload('3273010101998888'))
            ->assertCreated()
            ->json('household');

        $original = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/pkh-records', [
                'household_id' => $household['id'],
                'participation_status' => 'needs_verification',
                'source' => 'Pendamping PKH',
                'verified_at' => '2026-12-01',
                'verification_status' => 'unverified',
            ])
            ->assertCreated()
            ->json('record');

        $revision = $this->actingAs($owner, 'sanctum')
            ->putJson('/api/v1/pkh-records/'.$original['id'], [
                'household_id' => $household['id'],
                'participation_status' => 'registered',
                'reference_number' => 'PKH-2026-99',
                'source' => 'Pendamping PKH',
                'verified_at' => '2026-12-10',
                'verification_status' => 'verified_internal',
            ])
            ->assertOk()
            ->json('record');

        $this->assertNotSame($original['id'], $revision['id']);
        $this->assertDatabaseHas('pkh_records', [
            'id' => $original['id'],
            'participation_status' => 'needs_verification',
        ]);
        $this->assertSame(2, PkhRecord::query()->count());
    }
}
