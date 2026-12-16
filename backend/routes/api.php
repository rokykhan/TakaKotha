<?php

use App\Http\Controllers\Api\V1\AccountController;
use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\DueController;
use App\Http\Controllers\Api\V1\PlanningController;
use App\Http\Controllers\Api\V1\PlatformController;
use App\Http\Controllers\Api\V1\RecurringTransactionController;
use App\Http\Controllers\Api\V1\ReportController;
use App\Http\Controllers\Api\V1\SecurityController;
use App\Http\Controllers\Api\V1\SubscriptionController;
use App\Http\Controllers\Api\V1\SupportController;
use App\Http\Controllers\Api\V1\TransactionController;
use App\Http\Controllers\Api\V1\WalletController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function () {
    Route::get('/health', fn () => response()->json(['status' => 'ok', 'app' => 'TakaKotha']));

    // Public auth endpoints
    Route::post('/auth/register', [AuthController::class, 'register'])->middleware('throttle:10,1');
    Route::post('/auth/login', [AuthController::class, 'login'])->middleware('throttle:15,1');
    Route::post('/auth/forgot-password', [AuthController::class, 'forgotPassword'])->middleware('throttle:6,1');
    Route::post('/auth/reset-password', [AuthController::class, 'resetPassword'])->middleware('throttle:6,1');
    Route::post('/auth/restore-account', [AuthController::class, 'restoreAccount'])->middleware('throttle:6,1');

    Route::get('/plans', [AuthController::class, 'plans']);

    // Authenticated endpoints
    Route::middleware('auth:sanctum')->group(function () {
        // Accessible while PIN-locked so users can verify, inspect lock status, or log out
        Route::post('/auth/logout', [AuthController::class, 'logout']);
        Route::get('/me', [AuthController::class, 'me']);
        Route::post('/pin/verify', [SecurityController::class, 'verifyPin'])->middleware('throttle:10,1');

        // Everything else requires PIN to be unlocked if the user enabled PIN lock
        Route::middleware('pin.unlocked')->group(function () {
            Route::put('/preferences', [AuthController::class, 'updatePreferences']);
            Route::post('/account/delete-request', [AuthController::class, 'deleteRequest']);

            // Security & PIN management
            Route::get('/security', [SecurityController::class, 'overview']);
            Route::put('/security/password', [SecurityController::class, 'updatePassword']);
            Route::post('/security/2fa/enable', [SecurityController::class, 'enable2fa'])->middleware('throttle:two-factor-enable');
            Route::post('/security/2fa/confirm', [SecurityController::class, 'confirm2fa'])->middleware('throttle:two-factor-confirm');
            Route::delete('/security/2fa', [SecurityController::class, 'disable2fa'])->middleware('throttle:two-factor-disable');
            Route::post('/pin/setup', [SecurityController::class, 'setupPin'])->middleware('throttle:10,1');
            Route::post('/pin/toggle', [SecurityController::class, 'togglePin'])->middleware('throttle:10,1');

            // Platform
            Route::get('/notifications', [PlatformController::class, 'notifications']);
            Route::post('/notifications/read-all', [PlatformController::class, 'markAllRead']);
            Route::get('/stars', [PlatformController::class, 'stars']);
            Route::get('/activity', [PlatformController::class, 'activity']);

            // Qora live support chat
            Route::get('/support/messages', [SupportController::class, 'index']);
            Route::post('/support/messages', [SupportController::class, 'store'])->middleware('throttle:20,1');
            Route::delete('/support/messages', [SupportController::class, 'clear']);

            // Trial & billing checkout
            Route::get('/billing/overview', [SubscriptionController::class, 'overview']);
            Route::post('/billing/trial/start', [SubscriptionController::class, 'startTrial']);
            Route::post('/billing/checkout', [SubscriptionController::class, 'checkout'])->middleware('throttle:10,1');
            Route::get('/billing/orders', [SubscriptionController::class, 'orders']);

            // Invitations addressed to current user
            Route::get('/invitations', [AccountController::class, 'myInvitations']);
            Route::post('/invitations/{token}/accept', [AccountController::class, 'acceptInvitation']);
            Route::post('/invitations/{token}/decline', [AccountController::class, 'declineInvitation']);

            // Multi-account list & create
            Route::get('/accounts', [AccountController::class, 'index']);
            Route::post('/accounts', [AccountController::class, 'store']);

            // Account-scoped routes (strict isolation via account.member middleware)
            Route::prefix('accounts/{account}')->middleware('account.member')->group(function () {
                // Read routes (all roles)
                Route::get('/dashboard', [TransactionController::class, 'dashboard']);
                Route::get('/transactions/{transaction}/receipt', [TransactionController::class, 'receipt']);
                Route::get('/transactions/analytics', [TransactionController::class, 'analytics']);
                Route::get('/transactions/trash', [TransactionController::class, 'trash']);
                Route::get('/recurring', [RecurringTransactionController::class, 'index']);
                Route::get('/categories', [TransactionController::class, 'categories']);
                Route::get('/categories/suggest', [TransactionController::class, 'suggestCategory']);

                Route::get('/wallets', [WalletController::class, 'index']);
                Route::get('/wallets/history', [WalletController::class, 'history']);

                Route::get('/people', [DueController::class, 'people']);
                Route::get('/dues', [DueController::class, 'index']);
                Route::get('/dues/{due}/share-text', [DueController::class, 'shareText']);
                Route::get('/dues/{due}/statement/pdf', [DueController::class, 'statementPdf']);

                Route::get('/budgets', [PlanningController::class, 'budgets']);
                Route::get('/savings', [PlanningController::class, 'savings']);
                Route::get('/tasks', [PlanningController::class, 'tasks']);
                Route::get('/notes', [PlanningController::class, 'notes']);

                Route::get('/report/settings', [ReportController::class, 'settings']);
                Route::get('/reports/summary', [ReportController::class, 'summary']);
                Route::get('/reports/{report}/download', [ReportController::class, 'download']);

                Route::get('/members', [AccountController::class, 'members']);
                Route::delete('/members/{member}', [AccountController::class, 'removeMember']);

                // Mutation routes (owner, admin, editor)
                Route::middleware('account.member:owner,admin,editor')->group(function () {
                    Route::post('/categories', [TransactionController::class, 'storeCategory']);
                    Route::put('/categories/{category}', [TransactionController::class, 'updateCategory']);
                    Route::delete('/categories/{category}', [TransactionController::class, 'destroyCategory']);

                    Route::post('/transactions/bulk-delete', [TransactionController::class, 'bulkDestroy']);
                    Route::post('/transactions/{transactionId}/restore', [TransactionController::class, 'restore'])->whereNumber('transactionId');
                    Route::delete('/transactions/{transactionId}/force', [TransactionController::class, 'forceDestroy'])->whereNumber('transactionId');
                    Route::post('/transactions', [TransactionController::class, 'store']);
                    Route::put('/transactions/{transaction}', [TransactionController::class, 'update']);
                    Route::delete('/transactions/{transaction}', [TransactionController::class, 'destroy']);

                    Route::post('/recurring', [RecurringTransactionController::class, 'store']);
                    Route::put('/recurring/{recurring}', [RecurringTransactionController::class, 'update']);
                    Route::patch('/recurring/{recurring}/toggle', [RecurringTransactionController::class, 'toggle']);
                    Route::delete('/recurring/{recurring}', [RecurringTransactionController::class, 'destroy']);
                    Route::post('/recurring/{recurring}/run-now', [RecurringTransactionController::class, 'runNow']);

                    Route::post('/wallets', [WalletController::class, 'store']);
                    Route::patch('/wallets/{wallet}/archive', [WalletController::class, 'archive']);
                    Route::delete('/wallets/{wallet}', [WalletController::class, 'destroy']);
                    Route::post('/wallets/transfer', [WalletController::class, 'transfer']);

                    Route::post('/people', [DueController::class, 'storePerson']);
                    Route::post('/dues', [DueController::class, 'store']);
                    Route::delete('/dues/{due}', [DueController::class, 'destroy']);
                    Route::post('/dues/{due}/settle', [DueController::class, 'settle']);
                    Route::post('/dues/{due}/remind-sms', [DueController::class, 'remindSms'])->middleware('throttle:sms-reminder');

                    Route::post('/budgets', [PlanningController::class, 'storeBudget']);
                    Route::delete('/budgets/{budget}', [PlanningController::class, 'destroyBudget']);

                    Route::post('/savings', [PlanningController::class, 'storeSaving']);
                    Route::delete('/savings/{goal}', [PlanningController::class, 'destroySaving']);
                    Route::post('/savings/{goal}/contributions', [PlanningController::class, 'contributeSaving']);

                    Route::post('/tasks', [PlanningController::class, 'storeTask']);
                    Route::patch('/tasks/{task}/toggle', [PlanningController::class, 'toggleTask']);
                    Route::delete('/tasks/{task}', [PlanningController::class, 'destroyTask']);

                    Route::post('/notes', [PlanningController::class, 'storeNote']);
                    Route::put('/notes/{note}', [PlanningController::class, 'updateNote']);
                    Route::delete('/notes/{note}', [PlanningController::class, 'destroyNote']);

                    Route::post('/reports/pdf', [ReportController::class, 'generatePdf']);
                });

                // Admin/Owner routes
                Route::middleware('account.member:owner,admin')->group(function () {
                    Route::put('/settings', [AccountController::class, 'updateSettings']);
                    Route::post('/report/settings', [ReportController::class, 'updateSettings']);
                    Route::put('/members/{member}', [AccountController::class, 'updateMemberRole']);
                    Route::get('/invitations', [AccountController::class, 'invitations']);
                    Route::post('/invitations', [AccountController::class, 'invite']);
                    Route::delete('/invitations/{invitation}', [AccountController::class, 'revokeInvitation']);
                });
            });
        });
    });
});

require __DIR__.'/api_standout.php';
