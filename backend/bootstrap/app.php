<?php

use App\Http\Middleware\EnsureFeature;
use App\Http\Middleware\EnsureModule;
use App\Http\Middleware\EnsurePermission;
use App\Http\Middleware\EnsurePlatformAdmin;
use App\Http\Middleware\EnsurePlatformRole;
use App\Http\Middleware\EnsureTenantWritable;
use App\Http\Middleware\ForceHttps;
use App\Http\Middleware\ResolveTenant;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Routing\Middleware\SubstituteBindings;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->append(ForceHttps::class);
        $middleware->throttleApi();

        $middleware->alias([
            'tenant' => ResolveTenant::class,
            'tenant.writable' => EnsureTenantWritable::class,
            'permission' => EnsurePermission::class,
            'module' => EnsureModule::class,
            'feature' => EnsureFeature::class,
            'platform' => EnsurePlatformAdmin::class,
            'platform.role' => EnsurePlatformRole::class,
        ]);

        $middleware->api(remove: [
            SubstituteBindings::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
