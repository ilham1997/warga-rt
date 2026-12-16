<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ApiRateLimiterTest extends TestCase
{
    use RefreshDatabase;

    public function test_api_requests_are_limited_globally_with_json_response(): void
    {
        config(['app.api_rate_limit' => 2]);

        $this->getJson('/api/v1/plans')->assertOk();
        $this->getJson('/api/v1/plans')->assertOk();

        $this->getJson('/api/v1/plans')
            ->assertStatus(429)
            ->assertHeader('Retry-After')
            ->assertJsonPath('message', 'Terlalu banyak permintaan. Silakan coba lagi beberapa saat lagi.');
    }
}
