<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\DueRecord;
use App\Models\Wallet;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** "How much can I spend today": money in hand, less what must be paid this month. */
class DailySpendController extends Controller
{
    public function show(Account $account, PlanningController $planning): JsonResponse
    {
        $today = now('Asia/Dhaka');
        $daysLeft = $today->daysInMonth - $today->day + 1;

        $balance = (string) (Wallet::where('account_id', $account->id)
            ->where('currency', $account->base_currency)
            ->where('is_archived', false)
            ->sum('current_balance') ?? '0');

        $payable = DueRecord::where('account_id', $account->id)
            ->where('direction', 'payable')
            ->where('status', '!=', 'settled')
            ->where(fn ($q) => $q->whereNull('due_date')->orWhere('due_date', '<=', $today->copy()->endOfMonth()->toDateString()))
            ->get()
            ->reduce(fn (string $sum, $d) => bcadd($sum, $d->remaining_amount, 4), '0.0000');

        $available = bcsub($balance, $payable, 4);
        $pool = $available;

        // If budgets exist, do not suggest more than what is left in them.
        $request = Request::create('/', 'GET', ['month' => $today->format('Y-m')]);
        $budgets = collect($planning->budgets($request, $account)->getData(true)['data'])
            ->filter(fn ($b) => (float) $b['limit_amount'] > 0);
        $budgetLeft = null;
        if ($budgets->isNotEmpty()) {
            $budgetLeft = $budgets->reduce(
                fn (string $sum, $b) => bccomp((string) $b['remaining_amount'], '0', 4) > 0
                    ? bcadd($sum, (string) $b['remaining_amount'], 4)
                    : $sum,
                '0.0000'
            );
            if (bccomp($budgetLeft, $pool, 4) < 0) {
                $pool = $budgetLeft;
            }
        }

        return response()->json([
            'per_day' => bccomp($pool, '0', 4) > 0 ? bcdiv($pool, (string) $daysLeft, 2) : '0.00',
            'days_left' => $daysLeft,
            'balance' => $balance,
            'payable' => $payable,
            'available' => $available,
            'budget_left' => $budgetLeft,
        ]);
    }
}
