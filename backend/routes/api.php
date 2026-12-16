<?php

use App\Http\Controllers\Api\V1\AppReleaseController;
use App\Http\Controllers\Api\V1\AuditLogController;
use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\CitizenSubmissionController;
use App\Http\Controllers\Api\V1\ContributionBillController;
use App\Http\Controllers\Api\V1\ContributionPaymentController;
use App\Http\Controllers\Api\V1\ContributionTypeController;
use App\Http\Controllers\Api\V1\DashboardController;
use App\Http\Controllers\Api\V1\ExportController;
use App\Http\Controllers\Api\V1\HealthController;
use App\Http\Controllers\Api\V1\HouseholdController;
use App\Http\Controllers\Api\V1\ImportController;
use App\Http\Controllers\Api\V1\InvitationController;
use App\Http\Controllers\Api\V1\LetterApplicationController;
use App\Http\Controllers\Api\V1\LetterController;
use App\Http\Controllers\Api\V1\LetterTemplateController;
use App\Http\Controllers\Api\V1\LetterVerificationController;
use App\Http\Controllers\Api\V1\MapController;
use App\Http\Controllers\Api\V1\PaymentWebhookController;
use App\Http\Controllers\Api\V1\PkhRecordController;
use App\Http\Controllers\Api\V1\Platform\PlatformAppReleaseController;
use App\Http\Controllers\Api\V1\Platform\PlatformDashboardController;
use App\Http\Controllers\Api\V1\Platform\PlatformOrderController;
use App\Http\Controllers\Api\V1\Platform\PlatformPlanController;
use App\Http\Controllers\Api\V1\Platform\PlatformSettingController;
use App\Http\Controllers\Api\V1\Platform\PlatformSubscriptionController;
use App\Http\Controllers\Api\V1\Platform\PlatformTenantController;
use App\Http\Controllers\Api\V1\Platform\PlatformUserController;
use App\Http\Controllers\Api\V1\PortalController;
use App\Http\Controllers\Api\V1\PrivacyController;
use App\Http\Controllers\Api\V1\PublicPlanController;
use App\Http\Controllers\Api\V1\PublicSettingController;
use App\Http\Controllers\Api\V1\RegionController;
use App\Http\Controllers\Api\V1\ReportController;
use App\Http\Controllers\Api\V1\ResidentController;
use App\Http\Controllers\Api\V1\ResidentMutationController;
use App\Http\Controllers\Api\V1\SocialAssessmentController;
use App\Http\Controllers\Api\V1\SocialImportController;
use App\Http\Controllers\Api\V1\SubscriptionController;
use App\Http\Controllers\Api\V1\TenantProfileController;
use App\Http\Controllers\Api\V1\TenantUserController;
use Illuminate\Routing\Middleware\SubstituteBindings;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function (): void {
    Route::get('health', HealthController::class);
    Route::get('plans', [PublicPlanController::class, 'index']);
    Route::get('settings/public', PublicSettingController::class);
    Route::get('settings/logo', [PublicSettingController::class, 'logo'])->name('settings.logo')->middleware('signed');
    Route::get('settings/login-background', [PublicSettingController::class, 'loginBackground'])
        ->name('settings.login-background')
        ->middleware('signed');
    Route::get('tenants/{tenant}/logo', [TenantProfileController::class, 'logo'])->name('tenant.logo')->middleware('signed');
    Route::post('payments/webhook/{provider}', PaymentWebhookController::class)->middleware('throttle:120,1');
    Route::post('webhooks/wijayapay', PaymentWebhookController::class)
        ->defaults('provider', 'wijayapay')
        ->middleware('throttle:120,1');
    Route::get('letters/verify/{token}', [LetterVerificationController::class, 'show'])->middleware('throttle:30,1');

    Route::prefix('regions')->group(function (): void {
        Route::get('provinces', [RegionController::class, 'provinces']);
        Route::get('regencies', [RegionController::class, 'regencies']);
        Route::get('districts', [RegionController::class, 'districts']);
        Route::get('villages', [RegionController::class, 'villages']);
    });

    Route::post('auth/register', [AuthController::class, 'register'])->middleware('throttle:5,1');
    Route::post('auth/login', [AuthController::class, 'login'])->middleware('throttle:8,1');
    Route::post('auth/forgot-password', [AuthController::class, 'forgotPassword'])->middleware('throttle:5,1');
    Route::post('auth/reset-password', [AuthController::class, 'resetPassword'])->middleware('throttle:5,1');
    Route::get('auth/invitations/{token}', [InvitationController::class, 'show'])->middleware('throttle:30,1');
    Route::post('auth/invitations/{token}/accept', [InvitationController::class, 'accept'])->middleware('throttle:10,1');

    Route::middleware('auth:sanctum')->group(function (): void {
        Route::get('auth/me', [AuthController::class, 'me']);
        Route::post('auth/privacy-consent', [AuthController::class, 'consentPrivacy']);
        Route::post('auth/logout', [AuthController::class, 'logout']);
        Route::put('auth/profile', [AuthController::class, 'updateProfile']);
        Route::put('auth/password', [AuthController::class, 'changePassword']);
        Route::post('auth/mfa/setup', [AuthController::class, 'mfaSetup']);
        Route::post('auth/mfa/confirm', [AuthController::class, 'mfaConfirm']);
        Route::post('auth/mfa/disable', [AuthController::class, 'mfaDisable']);

        Route::prefix('platform')->middleware(['platform', SubstituteBindings::class])->group(function (): void {
            Route::get('dashboard', PlatformDashboardController::class);
            Route::get('health', [HealthController::class, 'detailed']);

            Route::get('tenants', [PlatformTenantController::class, 'index']);
            Route::get('tenants/{tenant}', [PlatformTenantController::class, 'show']);
            Route::get('tenants/{tenant}/diagnostics', [PlatformTenantController::class, 'diagnostics']);
            Route::get('tenants/{tenant}/support-workspace', [PlatformTenantController::class, 'supportWorkspace']);
            Route::put('tenants/{tenant}/status', [PlatformTenantController::class, 'updateStatus'])->middleware('platform.role:superadmin');

            Route::get('plans', [PlatformPlanController::class, 'index']);
            Route::post('plans', [PlatformPlanController::class, 'store'])->middleware('platform.role:superadmin');
            Route::put('plans/{plan}', [PlatformPlanController::class, 'update'])->middleware('platform.role:superadmin');
            Route::delete('plans/{plan}', [PlatformPlanController::class, 'destroy'])->middleware('platform.role:superadmin');

            Route::get('orders', [PlatformOrderController::class, 'index']);
            Route::post('orders/{order}/mark-paid', [PlatformOrderController::class, 'markPaid'])->middleware('platform.role:superadmin');
            Route::post('orders/{order}/cancel', [PlatformOrderController::class, 'cancel'])->middleware('platform.role:superadmin');
            Route::get('orders/{order}/proof', [PlatformOrderController::class, 'proof'])->middleware('platform.role:superadmin');

            Route::get('subscriptions', [PlatformSubscriptionController::class, 'subscriptions']);
            Route::post('subscriptions/{subscription}/cancel', [PlatformSubscriptionController::class, 'cancelSubscription'])->middleware('platform.role:superadmin');
            Route::get('licenses', [PlatformSubscriptionController::class, 'licenses']);
            Route::post('licenses/{license}/revoke', [PlatformSubscriptionController::class, 'revokeLicense'])->middleware('platform.role:superadmin');

            Route::get('users', [PlatformUserController::class, 'index'])->middleware('platform.role:superadmin');
            Route::post('users', [PlatformUserController::class, 'store'])->middleware('platform.role:superadmin');
            Route::put('users/{user}', [PlatformUserController::class, 'update'])->middleware('platform.role:superadmin');

            Route::get('app-releases', [PlatformAppReleaseController::class, 'index']);
            Route::post('app-releases', [PlatformAppReleaseController::class, 'store'])
                ->middleware('platform.role:superadmin');
            Route::get('app-releases/{appRelease}/download', [PlatformAppReleaseController::class, 'download']);
            Route::delete('app-releases/{appRelease}', [PlatformAppReleaseController::class, 'destroy'])
                ->middleware('platform.role:superadmin');

            Route::get('audit-logs', [AuditLogController::class, 'index']);

            Route::get('settings', [PlatformSettingController::class, 'show']);
            Route::post('settings', [PlatformSettingController::class, 'update'])->middleware('platform.role:superadmin');
        });

        Route::middleware(['tenant', SubstituteBindings::class])->group(function (): void {
            Route::get('app-releases', [AppReleaseController::class, 'index']);
            Route::get('app-releases/{appRelease}/download', [AppReleaseController::class, 'download']);

            Route::get('dashboard', DashboardController::class)->middleware('permission:dashboard.view');

            Route::get('tenant/profile', [TenantProfileController::class, 'show'])->middleware('permission:settings.view');
            Route::put('tenant/profile', [TenantProfileController::class, 'update'])
                ->middleware(['tenant.writable', 'permission:settings.manage']);
            Route::post('tenant/profile/logo', [TenantProfileController::class, 'updateLogo'])
                ->middleware(['tenant.writable', 'permission:settings.manage', 'feature:custom_branding']);
            Route::patch('tenant/profile/coordinates', [TenantProfileController::class, 'updateCoordinates'])
                ->middleware(['tenant.writable', 'permission:coordinates.manage']);
            Route::get('tenant/subscription', SubscriptionController::class)->middleware('permission:subscription.view');
            Route::post('tenant/subscription/orders', [SubscriptionController::class, 'renew'])
                ->middleware('permission:subscription.manage');
            Route::post('tenant/subscription/orders/{order}/cancel', [SubscriptionController::class, 'cancelOrder'])
                ->middleware('permission:subscription.manage');
            Route::post('tenant/subscription/orders/{order}/checkout', [SubscriptionController::class, 'checkout'])
                ->middleware('permission:subscription.manage');
            Route::get('tenant/subscription/orders/{order}/status', [SubscriptionController::class, 'orderStatus'])
                ->middleware('permission:subscription.view');
            Route::post('tenant/subscription/orders/{order}/proof', [SubscriptionController::class, 'uploadProof'])
                ->middleware('permission:subscription.manage');

            Route::get('tenant/users', [TenantUserController::class, 'index'])->middleware('permission:users.view');
            Route::get('tenant/users/{membership}', [TenantUserController::class, 'show'])->middleware('permission:users.view');
            Route::post('tenant/users', [TenantUserController::class, 'store'])
                ->middleware(['tenant.writable', 'permission:users.manage']);
            Route::put('tenant/users/{membership}', [TenantUserController::class, 'update'])
                ->middleware(['tenant.writable', 'permission:users.manage']);
            Route::delete('tenant/users/{membership}', [TenantUserController::class, 'destroy'])
                ->middleware(['tenant.writable', 'permission:users.manage']);

            Route::get('households/options', [HouseholdController::class, 'options'])->middleware('permission:households.view');
            Route::get('map/points', MapController::class)->middleware('permission:households.view');
            Route::get('households', [HouseholdController::class, 'index'])->middleware('permission:households.view');
            Route::get('households/{household}', [HouseholdController::class, 'show'])->middleware('permission:households.view');
            Route::post('households', [HouseholdController::class, 'store'])
                ->middleware(['tenant.writable', 'permission:households.manage']);
            Route::put('households/{household}', [HouseholdController::class, 'update'])
                ->middleware(['tenant.writable', 'permission:households.manage']);
            Route::patch('households/{household}/coordinates', [HouseholdController::class, 'updateCoordinates'])
                ->middleware(['tenant.writable', 'permission:coordinates.manage']);
            Route::delete('households/{household}', [HouseholdController::class, 'destroy'])
                ->middleware(['tenant.writable', 'permission:households.manage']);

            Route::get('residents/options', [ResidentController::class, 'options'])->middleware('permission:residents.view');
            Route::get('residents/mutations', [ResidentMutationController::class, 'index'])->middleware('permission:residents.view');
            Route::get('residents', [ResidentController::class, 'index'])->middleware('permission:residents.view');
            Route::post('residents/{resident}/account', [ResidentController::class, 'createAccount'])
                ->middleware(['tenant.writable', 'permission:users.manage']);
            Route::post('residents/{resident}/mutations', [ResidentMutationController::class, 'store'])
                ->middleware(['tenant.writable', 'permission:residents.manage']);
            Route::get('residents/{resident}', [ResidentController::class, 'show'])->middleware('permission:residents.view');
            Route::post('residents', [ResidentController::class, 'store'])
                ->middleware(['tenant.writable', 'permission:residents.manage']);
            Route::put('residents/{resident}', [ResidentController::class, 'update'])
                ->middleware(['tenant.writable', 'permission:residents.manage']);
            Route::post('residents/{resident}/status', [ResidentController::class, 'changeStatus'])
                ->middleware(['tenant.writable', 'permission:status_histories.manage']);
            Route::delete('residents/{resident}', [ResidentController::class, 'destroy'])
                ->middleware(['tenant.writable', 'permission:residents.manage']);

            Route::get('contribution-types', [ContributionTypeController::class, 'index'])->middleware('permission:contributions.view');
            Route::post('contribution-types', [ContributionTypeController::class, 'store'])
                ->middleware(['tenant.writable', 'permission:contributions.manage']);
            Route::put('contribution-types/{contributionType}', [ContributionTypeController::class, 'update'])
                ->middleware(['tenant.writable', 'permission:contributions.manage']);
            Route::delete('contribution-types/{contributionType}', [ContributionTypeController::class, 'destroy'])
                ->middleware(['tenant.writable', 'permission:contributions.manage']);

            Route::get('bills', [ContributionBillController::class, 'index'])->middleware('permission:contributions.view');
            Route::post('bills/generate', [ContributionBillController::class, 'generate'])
                ->middleware(['tenant.writable', 'permission:contributions.manage']);
            Route::post('bills', [ContributionBillController::class, 'store'])
                ->middleware(['tenant.writable', 'permission:contributions.manage']);
            Route::get('bills/{bill}', [ContributionBillController::class, 'show'])->middleware('permission:contributions.view');
            Route::put('bills/{bill}', [ContributionBillController::class, 'update'])
                ->middleware(['tenant.writable', 'permission:contributions.manage']);
            Route::post('bills/{bill}/cancel', [ContributionBillController::class, 'cancel'])
                ->middleware(['tenant.writable', 'permission:contributions.manage']);
            Route::post('bills/{bill}/payments', [ContributionPaymentController::class, 'store'])
                ->middleware(['tenant.writable', 'permission:contributions.manage']);

            Route::get('payments', [ContributionPaymentController::class, 'index'])->middleware('permission:contributions.view');
            Route::get('payments/{payment}/proof', [ContributionPaymentController::class, 'proof'])->middleware(['permission:contributions.view', 'throttle:60,1']);
            Route::post('payments/{payment}/cancel', [ContributionPaymentController::class, 'cancel'])
                ->middleware(['tenant.writable', 'permission:contributions.manage']);

            Route::get('social-assessments', [SocialAssessmentController::class, 'index'])->middleware('permission:social.view');
            Route::get('social-assessments/{assessment}', [SocialAssessmentController::class, 'show'])->middleware('permission:social.view');
            Route::post('social-assessments', [SocialAssessmentController::class, 'store'])
                ->middleware(['tenant.writable', 'permission:social.manage']);
            Route::put('social-assessments/{assessment}', [SocialAssessmentController::class, 'update'])
                ->middleware(['tenant.writable', 'permission:social.manage']);

            Route::get('pkh-records', [PkhRecordController::class, 'index'])->middleware('permission:social.view');
            Route::get('pkh-records/{record}', [PkhRecordController::class, 'show'])->middleware('permission:social.view');
            Route::post('pkh-records', [PkhRecordController::class, 'store'])
                ->middleware(['tenant.writable', 'permission:social.manage']);
            Route::put('pkh-records/{record}', [PkhRecordController::class, 'update'])
                ->middleware(['tenant.writable', 'permission:social.manage']);

            Route::get('reports/households', [ReportController::class, 'households'])->middleware('permission:reports.population');
            Route::get('reports/population', [ReportController::class, 'population'])->middleware('permission:reports.population');
            Route::get('reports/finance', [ReportController::class, 'finance'])->middleware('permission:reports.finance');
            Route::get('reports/social', [ReportController::class, 'social'])->middleware('permission:reports.social');

            Route::get('letters', [LetterController::class, 'index'])->middleware('permission:letters.view');
            Route::post('letters', [LetterController::class, 'store'])
                ->middleware(['tenant.writable', 'permission:letters.manage']);
            Route::get('letters/{letter}', [LetterController::class, 'show'])->middleware(['permission:letters.view', 'throttle:60,1']);
            Route::get('letters/{letter}/pdf', [LetterController::class, 'pdf'])->middleware(['permission:letters.view', 'throttle:30,1']);
            Route::get('letters/{letter}/docx', [LetterController::class, 'docx'])->middleware(['permission:letters.view', 'throttle:30,1']);

            Route::get('letter-templates', [LetterTemplateController::class, 'index'])->middleware('permission:letter_templates.view');
            Route::post('letter-templates', [LetterTemplateController::class, 'store'])
                ->middleware(['tenant.writable', 'permission:letter_templates.manage']);
            Route::get('letter-templates/{letterTemplate}', [LetterTemplateController::class, 'show'])->middleware('permission:letter_templates.view');
            Route::put('letter-templates/{letterTemplate}', [LetterTemplateController::class, 'update'])
                ->middleware(['tenant.writable', 'permission:letter_templates.manage']);
            Route::delete('letter-templates/{letterTemplate}', [LetterTemplateController::class, 'destroy'])
                ->middleware(['tenant.writable', 'permission:letter_templates.manage']);

            Route::get('letter-applications', [LetterApplicationController::class, 'index'])->middleware('permission:letter_applications.view');
            Route::post('letter-applications/{letterApplication}/approve', [LetterApplicationController::class, 'approve'])
                ->middleware(['tenant.writable', 'permission:letter_applications.manage']);
            Route::post('letter-applications/{letterApplication}/reject', [LetterApplicationController::class, 'reject'])
                ->middleware(['tenant.writable', 'permission:letter_applications.manage']);

            Route::get('citizen-submissions', [CitizenSubmissionController::class, 'index'])->middleware('permission:citizen_submissions.view');
            Route::put('citizen-submissions/{citizenSubmission}', [CitizenSubmissionController::class, 'update'])
                ->middleware(['tenant.writable', 'permission:citizen_submissions.manage']);

            Route::prefix('portal')->middleware('permission:portal.view')->group(function (): void {
                Route::get('overview', [PortalController::class, 'overview']);
                Route::get('submissions', [PortalController::class, 'submissions']);
                Route::post('submissions', [PortalController::class, 'storeSubmission'])
                    ->middleware(['tenant.writable', 'permission:portal.submit']);
                Route::get('applications', [PortalController::class, 'applications']);
                Route::post('applications', [PortalController::class, 'storeApplication'])
                    ->middleware(['tenant.writable', 'permission:portal.submit']);
                Route::get('letters', [PortalController::class, 'letters']);
                Route::get('letters/{letter}/pdf', [PortalController::class, 'letterPdf'])->middleware('throttle:30,1');
                Route::get('letters/{letter}/docx', [PortalController::class, 'letterDocx'])->middleware('throttle:30,1');
            });

            Route::get('exports/households', [ExportController::class, 'households'])->middleware(['permission:exports.population', 'throttle:20,1']);
            Route::get('exports/residents', [ExportController::class, 'residents'])->middleware(['permission:exports.population', 'throttle:20,1']);
            Route::get('exports/arrears', [ExportController::class, 'arrears'])->middleware(['permission:exports.finance', 'throttle:20,1']);
            Route::get('exports/social-assessments', [ExportController::class, 'socialAssessments'])->middleware(['permission:exports.social', 'throttle:20,1']);
            Route::get('exports/pkh', [ExportController::class, 'pkh'])->middleware(['permission:exports.social', 'throttle:20,1']);

            Route::get('imports/residents/template', [ImportController::class, 'template'])->middleware(['permission:residents.manage', 'module:imports', 'throttle:30,1']);
            Route::post('imports/residents/preview', [ImportController::class, 'preview'])->middleware(['permission:residents.manage', 'module:imports', 'throttle:20,1']);
            Route::post('imports/residents/commit', [ImportController::class, 'commit'])
                ->middleware(['tenant.writable', 'permission:residents.manage', 'module:imports', 'throttle:10,1']);
            Route::get('imports/households/template', [ImportController::class, 'householdsTemplate'])->middleware(['permission:residents.manage', 'module:imports', 'throttle:30,1']);
            Route::post('imports/households/preview', [ImportController::class, 'householdsPreview'])->middleware(['permission:residents.manage', 'module:imports', 'throttle:20,1']);
            Route::post('imports/households/commit', [ImportController::class, 'householdsCommit'])
                ->middleware(['tenant.writable', 'permission:residents.manage', 'module:imports', 'throttle:10,1']);
            Route::get('imports/status/{dataImport}', [ImportController::class, 'show'])->middleware('module:imports');
            Route::get('imports/desil/template', [SocialImportController::class, 'template'])
                ->middleware(['permission:social.manage', 'module:imports', 'throttle:30,1'])->defaults('kind', 'desil');
            Route::post('imports/desil/preview', [SocialImportController::class, 'preview'])
                ->middleware(['permission:social.manage', 'module:imports', 'throttle:20,1'])->defaults('kind', 'desil');
            Route::post('imports/desil/commit', [SocialImportController::class, 'commit'])
                ->middleware(['tenant.writable', 'permission:social.manage', 'module:imports', 'throttle:10,1'])->defaults('kind', 'desil');
            Route::get('imports/pkh/template', [SocialImportController::class, 'template'])
                ->middleware(['permission:social.manage', 'module:imports', 'throttle:30,1'])->defaults('kind', 'pkh');
            Route::post('imports/pkh/preview', [SocialImportController::class, 'preview'])
                ->middleware(['permission:social.manage', 'module:imports', 'throttle:20,1'])->defaults('kind', 'pkh');
            Route::post('imports/pkh/commit', [SocialImportController::class, 'commit'])
                ->middleware(['tenant.writable', 'permission:social.manage', 'module:imports', 'throttle:10,1'])->defaults('kind', 'pkh');

            Route::get('privacy/requests', [PrivacyController::class, 'requests']);
            Route::post('privacy/requests', [PrivacyController::class, 'storeRequest']);
            Route::put('privacy/requests/{privacyRequest}', [PrivacyController::class, 'updateRequest']);
            Route::get('privacy/incidents', [PrivacyController::class, 'incidents']);
            Route::post('privacy/incidents', [PrivacyController::class, 'storeIncident']);
            Route::put('privacy/incidents/{privacyIncident}', [PrivacyController::class, 'updateIncident']);
            Route::get('privacy/compliance', [PrivacyController::class, 'compliance']);
            Route::put('privacy/compliance', [PrivacyController::class, 'updateCompliance']);
            Route::post('privacy/compliance/document', [PrivacyController::class, 'uploadComplianceDocument']);
            Route::get('privacy/compliance/document', [PrivacyController::class, 'complianceDocument']);

            Route::get('audit-logs', [AuditLogController::class, 'index'])->middleware('permission:audit.view');
        });
    });
});
