<?php

namespace Tests\Feature;

use App\Models\ContributionType;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ContributionFlowTest extends TestCase
{
    use RefreshDatabase, TenantFixtures;

    public function test_bill_supports_partial_payments_and_recalculation_on_cancel(): void
    {
        [$owner] = $this->createTenantWithUser('owner');

        $household = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload('3273010101994444'))
            ->assertCreated()
            ->json('household');

        $type = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/contribution-types', [
                'name' => 'Iuran Uji',
                'description' => 'Iuran untuk pengujian.',
                'default_amount' => 50000,
                'billing_unit' => 'household',
                'frequency' => 'monthly',
                'due_day' => 10,
                'is_active' => true,
            ])
            ->assertCreated()
            ->json('contribution_type');

        $bill = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/bills', [
                'contribution_type_id' => $type['id'],
                'household_id' => $household['id'],
                'period' => '2026-12',
                'amount' => 50000,
                'adjustment' => 0,
                'due_date' => '2026-12-10',
            ])
            ->assertCreated()
            ->json('bill');

        $this->assertSame('unpaid', $bill['status']);

        $firstPayment = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/bills/'.$bill['id'].'/payments', [
                'amount' => 25000,
                'method' => 'cash',
                'paid_at' => '2026-12-11T10:00:00',
            ])
            ->assertCreated();

        $this->assertSame('partial', $firstPayment->json('bill.status'));
        $this->assertEquals(25000, $firstPayment->json('bill.remaining_amount'));

        $secondPayment = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/bills/'.$bill['id'].'/payments', [
                'amount' => 25000,
                'method' => 'transfer',
            ])
            ->assertCreated();

        $this->assertSame('paid', $secondPayment->json('bill.status'));
        $this->assertEquals(0, $secondPayment->json('bill.remaining_amount'));

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/payments/'.$secondPayment->json('payment.id').'/cancel')
            ->assertOk();

        $this->assertDatabaseHas('contribution_bills', [
            'id' => $bill['id'],
            'status' => 'partial',
        ]);

        $this->assertDatabaseHas('contribution_payments', [
            'id' => $secondPayment->json('payment.id'),
            'status' => 'cancelled',
        ]);
    }

    public function test_arrears_export_returns_unpaid_bills_with_kk_number(): void
    {
        [$owner] = $this->createTenantWithUser('owner');

        $household = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload('3273010101997777'))
            ->assertCreated()
            ->json('household');

        $type = ContributionType::create([
            'tenant_id' => $owner->memberships()->first()->tenant_id,
            'name' => 'Iuran Tunggakan Uji',
            'default_amount' => 25000,
            'billing_unit' => 'household',
            'frequency' => 'monthly',
            'due_day' => 10,
            'is_active' => true,
        ]);

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/bills', [
                'contribution_type_id' => $type->id,
                'household_id' => $household['id'],
                'period' => '2026-12',
                'amount' => 25000,
                'adjustment' => 0,
                'due_date' => '2026-12-10',
            ])
            ->assertCreated();

        $response = $this->actingAs($owner, 'sanctum')
            ->get('/api/v1/exports/arrears?period=2026-12')
            ->assertOk();

        $this->assertStringContainsString('3273010101997777', $response->streamedContent());
    }

    public function test_payment_cannot_exceed_remaining_bill_amount(): void
    {
        [$owner] = $this->createTenantWithUser('owner');

        $household = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload('3273010101995555'))
            ->assertCreated()
            ->json('household');

        $type = ContributionType::create([
            'tenant_id' => $owner->memberships()->first()->tenant_id,
            'name' => 'Iuran Uji 2',
            'default_amount' => 10000,
            'billing_unit' => 'household',
            'frequency' => 'monthly',
            'due_day' => 10,
            'is_active' => true,
        ]);

        $bill = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/bills', [
                'contribution_type_id' => $type->id,
                'household_id' => $household['id'],
                'period' => '2026-12',
                'amount' => 10000,
                'adjustment' => 0,
                'due_date' => '2026-12-10',
            ])
            ->assertCreated()
            ->json('bill');

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/bills/'.$bill['id'].'/payments', [
                'amount' => 15000,
                'method' => 'cash',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('amount');
    }

    public function test_generate_bills_skips_duplicate_targets_for_same_period(): void
    {
        [$owner] = $this->createTenantWithUser('owner');

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/households', $this->householdPayload('3273010101996666'))
            ->assertCreated();

        $type = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/contribution-types', [
                'name' => 'Iuran Bulanan Uji',
                'default_amount' => 15000,
                'billing_unit' => 'household',
                'frequency' => 'monthly',
                'due_day' => 10,
                'is_active' => true,
            ])
            ->assertCreated()
            ->json('contribution_type');

        $first = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/bills/generate', [
                'contribution_type_id' => $type['id'],
                'period' => '2026-12',
            ])
            ->assertOk();

        $this->assertSame(1, $first->json('created'));

        $second = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/v1/bills/generate', [
                'contribution_type_id' => $type['id'],
                'period' => '2026-12',
            ])
            ->assertOk();

        $this->assertSame(0, $second->json('created'));
        $this->assertSame(1, $second->json('skipped'));
    }
}
