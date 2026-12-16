<?php

namespace App\Http\Controllers\Api\V1\Platform;

use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Support\AuditService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class PlatformUserController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $query = User::query()
            ->where('is_platform_admin', true)
            ->when($request->filled('q'), function ($builder) use ($request): void {
                $search = '%'.$request->string('q')->toString().'%';
                $builder->where(fn ($query) => $query->where('name', 'like', $search)->orWhere('email', 'like', $search));
            })
            ->latest();

        return UserResource::collection($query->paginate($request->integer('per_page', 20))->withQueryString());
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'max:190', 'unique:users,email'],
            'password' => ['required', 'string', 'min:8'],
            'platform_role' => ['required', Rule::in(['superadmin', 'support'])],
        ]);

        $user = User::create([
            'name' => $data['name'],
            'email' => $data['email'],
            'password' => $data['password'],
            'is_platform_admin' => true,
            'platform_role' => $data['platform_role'],
            'platform_active' => true,
        ]);

        AuditService::log('platform.user.created', User::class, $user->id, ['role' => $user->platform_role]);

        return response()->json([
            'user' => new UserResource($user),
            'message' => 'Akun platform berhasil dibuat.',
        ], 201);
    }

    public function update(Request $request, User $user): JsonResponse
    {
        if (! $user->is_platform_admin) {
            abort(404);
        }

        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'platform_role' => ['required', Rule::in(['superadmin', 'support'])],
            'platform_active' => ['required', 'boolean'],
            'password' => ['nullable', 'string', 'min:8'],
        ]);

        if ($user->id === $request->user()->id && (! $data['platform_active'] || $data['platform_role'] !== 'superadmin')) {
            throw ValidationException::withMessages(['platform_role' => 'Anda tidak dapat menurunkan atau menonaktifkan akun sendiri.']);
        }

        if (($data['platform_role'] !== 'superadmin' || ! $data['platform_active']) && $this->isLastActiveSuperadmin($user)) {
            throw ValidationException::withMessages(['platform_role' => 'Minimal harus ada satu superadmin platform aktif.']);
        }

        $updates = [
            'name' => $data['name'],
            'platform_role' => $data['platform_role'],
            'platform_active' => $data['platform_active'],
        ];

        if (! empty($data['password'])) {
            $updates['password'] = $data['password'];
            $user->tokens()->delete();
        }

        $user->update($updates);
        AuditService::log('platform.user.updated', User::class, $user->id, [
            'role' => $user->platform_role,
            'active' => (bool) $user->platform_active,
        ]);

        return response()->json([
            'user' => new UserResource($user->fresh()),
            'message' => 'Akun platform diperbarui.',
        ]);
    }

    private function isLastActiveSuperadmin(User $user): bool
    {
        if (($user->platform_role ?: 'superadmin') !== 'superadmin' || $user->platform_active === false) {
            return false;
        }

        return User::query()
            ->where('is_platform_admin', true)
            ->where('platform_active', true)
            ->where(fn ($query) => $query->where('platform_role', 'superadmin')->orWhereNull('platform_role'))
            ->whereKeyNot($user->id)
            ->doesntExist();
    }
}
