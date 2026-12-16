<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\AuditLogResource;
use App\Models\AuditLog;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class AuditLogController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $query = AuditLog::query()
            ->with(['user', 'tenant'])
            ->when($request->filled('action'), fn ($builder) => $builder->where('action', 'like', '%'.$request->string('action')->toString().'%'))
            ->when($request->filled('entity_type'), function ($builder) use ($request): void {
                $builder->where('entity_type', 'like', '%'.$request->string('entity_type')->toString().'%');
            })
            ->when($request->filled('user_id'), fn ($builder) => $builder->where('user_id', $request->string('user_id')->toString()))
            ->when($request->filled('date_from'), fn ($builder) => $builder->whereDate('created_at', '>=', $request->date('date_from')))
            ->when($request->filled('date_to'), fn ($builder) => $builder->whereDate('created_at', '<=', $request->date('date_to')))
            ->latest('created_at');

        return AuditLogResource::collection(
            $query->paginate($request->integer('per_page', 20))->withQueryString()
        );
    }
}
