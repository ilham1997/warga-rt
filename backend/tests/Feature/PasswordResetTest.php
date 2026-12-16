<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use Tests\TestCase;

class PasswordResetTest extends TestCase
{
    use RefreshDatabase;

    public function test_user_can_reset_password_with_valid_token(): void
    {
        Notification::fake();

        $user = User::create([
            'name' => 'Pengguna Reset',
            'email' => 'reset@example.test',
            'password' => 'password-lama',
        ]);

        $this->postJson('/api/v1/auth/forgot-password', ['email' => $user->email])
            ->assertOk()
            ->assertJsonStructure(['message']);

        $token = Password::broker()->createToken($user);

        $this->postJson('/api/v1/auth/reset-password', [
            'token' => $token,
            'email' => $user->email,
            'password' => 'password-baru',
            'password_confirmation' => 'password-baru',
        ])->assertOk();

        $this->assertTrue(Hash::check('password-baru', $user->fresh()->password));
    }

    public function test_reset_password_rejects_invalid_token(): void
    {
        Notification::fake();

        $user = User::create([
            'name' => 'Pengguna Reset',
            'email' => 'reset-invalid@example.test',
            'password' => 'password-lama',
        ]);

        $this->postJson('/api/v1/auth/reset-password', [
            'token' => 'token-tidak-valid',
            'email' => $user->email,
            'password' => 'password-baru',
            'password_confirmation' => 'password-baru',
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('email');

        $this->assertTrue(Hash::check('password-lama', $user->fresh()->password));
    }
}
