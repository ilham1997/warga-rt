<?php

namespace Tests\Feature;

use App\Models\Household;
use App\Models\TenantUser;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TenantAccessTest extends TestCase
{
    use RefreshDatabase, TenantFixtures;

    public function test_tenant_cannot_read_or_write_another_tenant_household(): void
    {
        [$userA, $tenantA] = $this->createTenantWithUser();
        [, $tenantB] = $this->createTenantWithUser();

        $householdB = Household::create([
            'tenant_id' => $tenantB->id,
            ...$this->householdPayload('3273010101999001'),
        ]);

        $this->actingAs($userA, 'sanctum')
            ->getJson('/api/v1/households/'.$householdB->id)
            ->assertNotFound();

        $this->actingAs($userA, 'sanctum')
            ->putJson('/api/v1/households/'.$householdB->id, $this->householdPayload('3273010101999001'))
            ->assertNotFound();

        $this->actingAs($userA, 'sanctum')
            ->getJson('/api/v1/households')
            ->assertOk()
            ->assertJsonCount(0, 'data');

        $response = $this->actingAs($userA, 'sanctum')
            ->postJson('/api/v1/households', [
                ...$this->householdPayload('3273010101999002'),
                'tenant_id' => $tenantB->id,
            ])
            ->assertCreated();

        $this->assertDatabaseHas('households', [
            'id' => $response->json('household.id'),
            'tenant_id' => $tenantA->id,
        ]);
    }

    public function test_viewer_cannot_manage_data_or_read_social_modules(): void
    {
        [$viewer] = $this->createTenantWithUser('viewer');

        $this->actingAs($viewer, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload())
            ->assertForbidden();

        $this->actingAs($viewer, 'sanctum')
            ->getJson('/api/v1/social-assessments')
            ->assertForbidden();

        $this->actingAs($viewer, 'sanctum')
            ->getJson('/api/v1/pkh-records')
            ->assertForbidden();

        $this->actingAs($viewer, 'sanctum')
            ->getJson('/api/v1/households')
            ->assertOk();
    }

    public function test_sensitive_identifiers_are_masked_for_viewer_but_full_for_owner(): void
    {
        [$owner, $tenant] = $this->createTenantWithUser('owner');

        $householdResponse = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload('3273010101991111'))
            ->assertCreated();

        $householdId = $householdResponse->json('household.id');

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/residents', $this->residentPayload($householdId, '3273010101992222'))
            ->assertCreated();

        $viewer = User::create([
            'name' => 'Viewer Uji',
            'email' => 'viewer-'.uniqid().'@example.test',
            'password' => 'password',
        ]);

        TenantUser::create([
            'tenant_id' => $tenant->id,
            'user_id' => $viewer->id,
            'role' => 'viewer',
            'status' => 'active',
            'social_access' => false,
            'joined_at' => now(),
        ]);

        $residentList = $this->actingAs($viewer, 'sanctum')
            ->getJson('/api/v1/residents')
            ->assertOk();

        $this->assertSame('************2222', $residentList->json('data.0.nik'));
        $this->assertNull($residentList->json('data.0.nik_full'));

        $fullList = $this->actingAs($owner, 'sanctum')
            ->getJson('/api/v1/residents')
            ->assertOk();

        $this->assertSame('3273010101992222', $fullList->json('data.0.nik_full'));
    }

    public function test_suspended_tenant_cannot_perform_write_operations(): void
    {
        [$owner, $tenant] = $this->createTenantWithUser('owner', true, 'suspended');

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload())
            ->assertForbidden();

        $this->actingAs($owner, 'sanctum')
            ->getJson('/api/v1/households')
            ->assertOk();
    }

    public function test_household_quota_is_enforced_by_active_plan(): void
    {
        [$owner, , $plan] = $this->createTenantWithUser('owner');
        $plan->features()->where('feature_key', 'max_households')->update(['value' => '1']);

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload('3273010101993001'))
            ->assertCreated();

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload('3273010101993002'))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('kk_number');
    }
}
