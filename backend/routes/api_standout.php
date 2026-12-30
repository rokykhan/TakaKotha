<?php

use App\Http\Controllers\Api\V1\DailySpendController;
use App\Http\Controllers\Api\V1\DueShareController;
use App\Http\Controllers\Api\V1\EntryCheckController;
use App\Http\Controllers\Api\V1\InsightController;
use App\Http\Controllers\Api\V1\PriceController;
use App\Http\Controllers\Api\V1\QuickEntryController;
use App\Http\Controllers\Api\V1\SamityController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function () {
    // Public: the private link is the only credential.
    Route::post('/shared-dues/view', [DueShareController::class, 'view'])->middleware('throttle:30,1,shared-view');
    Route::post('/shared-dues/respond', [DueShareController::class, 'respond'])->middleware('throttle:10,1,shared-respond');

    Route::prefix('accounts/{account}')
        ->middleware(['auth:sanctum', 'pin.unlocked', 'account.member'])
        ->group(function () {
            Route::get('/daily-spend', [DailySpendController::class, 'show']);
            Route::get('/quick-entries', [QuickEntryController::class, 'index']);
            Route::get('/entry-check', [EntryCheckController::class, 'index']);
            Route::get('/forecast', [InsightController::class, 'forecast']);
            Route::get('/due-ranking', [InsightController::class, 'dueRanking']);
            Route::get('/summary', [InsightController::class, 'summary']);
            Route::get('/prices', [PriceController::class, 'index']);
            Route::get('/samities', [SamityController::class, 'index']);
            Route::get('/people/{person}/share-link', [DueShareController::class, 'status'])->whereNumber('person');

            Route::middleware('account.member:owner,admin,editor')->group(function () {
                Route::post('/people/{person}/share-link', [DueShareController::class, 'store'])->whereNumber('person');
                Route::delete('/people/{person}/share-link', [DueShareController::class, 'revoke'])->whereNumber('person');

                Route::post('/prices', [PriceController::class, 'store']);
                Route::delete('/prices/{record}', [PriceController::class, 'destroy'])->whereNumber('record');

                Route::post('/samities', [SamityController::class, 'store']);
                Route::delete('/samities/{samity}', [SamityController::class, 'destroy'])->whereNumber('samity');
                Route::post('/samities/{samity}/members', [SamityController::class, 'storeMember'])->whereNumber('samity');
                Route::delete('/samities/{samity}/members/{member}', [SamityController::class, 'destroyMember'])->whereNumber(['samity', 'member']);
                Route::put('/samities/{samity}/members/{member}/payment', [SamityController::class, 'setPayment'])->whereNumber(['samity', 'member']);
            });
        });
});
