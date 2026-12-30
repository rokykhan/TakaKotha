<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\DueRecord;
use App\Models\Transaction;
use App\Models\Wallet;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;

class InsightController extends Controller
{
    private const HORIZON_DAYS = 90;

    private const MIN_HISTORY_DAYS = 7;

    /** When the money in hand runs out if spending goes on as before. An estimate, not a promise. */
    public function forecast(Account $account): JsonResponse
    {
        $today = CarbonImmutable::parse(now('Asia/Dhaka')->toDateString());
        $from = $today->subDays(29);

        $expenses = Transaction::where('account_id', $account->id)->where('type', 'expense');
        $first = (clone $expenses)->min('occurred_at');
        $historyDays = $first ? min(30, (int) CarbonImmutable::parse($first)->diffInDays($today) + 1) : 0;

        $balance = (float) Wallet::where('account_id', $account->id)
            ->where('currency', $account->base_currency)
            ->where('is_archived', false)
            ->sum('current_balance');

        if ($historyDays < self::MIN_HISTORY_DAYS) {
            return response()->json(['enough_data' => false, 'balance' => number_format($balance, 2, '.', '')]);
        }

        $spent = (float) (clone $expenses)
            ->whereBetween('occurred_at', [$from->toDateString(), $today->toDateString()])
            ->sum('base_amount');
        $perDay = $spent / $historyDays;

        // Unpaid debts with a date fall on that date; overdue ones are due now.
        $payables = [];
        $dues = DueRecord::where('account_id', $account->id)
            ->where('direction', 'payable')
            ->where('currency', $account->base_currency)
            ->where('status', '!=', 'settled')
            ->whereNotNull('due_date')
            ->get();
        foreach ($dues as $due) {
            $date = max($due->due_date->toDateString(), $today->toDateString());
            $payables[$date] = ($payables[$date] ?? 0) + (float) $due->remaining_amount;
        }

        $left = $balance;
        $runOut = null;
        for ($i = 0; $i <= self::HORIZON_DAYS; $i++) {
            $date = $today->addDays($i)->toDateString();
            // Today's spending is already out of the balance.
            $left -= ($i > 0 ? $perDay : 0) + ($payables[$date] ?? 0);
            if ($left <= 0) {
                $runOut = $date;
                break;
            }
        }

        return response()->json([
            'enough_data' => true,
            'balance' => number_format($balance, 2, '.', ''),
            'per_day' => number_format($perDay, 2, '.', ''),
            'history_days' => $historyDays,
            'upcoming_payable' => number_format(array_sum($payables), 2, '.', ''),
            'run_out_date' => $runOut,
            'horizon_days' => self::HORIZON_DAYS,
        ]);
    }

    /** This month and the one before, and today, in plain totals. */
    public function summary(Account $account): JsonResponse
    {
        $today = CarbonImmutable::parse(now('Asia/Dhaka')->toDateString());
        $month = function (CarbonImmutable $from, CarbonImmutable $to) use ($account) {
            $rows = Transaction::where('account_id', $account->id)
                ->whereBetween('occurred_at', [$from->toDateString(), $to->toDateString()])
                ->with('category')
                ->get();
            $expenses = $rows->where('type', 'expense');
            $money = fn ($n) => number_format((float) $n, 2, '.', '');

            return [
                'month' => $from->format('Y-m'),
                'income' => $money($rows->where('type', 'income')->sum('base_amount')),
                'expense' => $money($expenses->sum('base_amount')),
                'categories' => $expenses->groupBy(fn ($t) => $t->category?->name ?? 'অন্যান্য')
                    ->map(fn ($group, $name) => ['name' => $name, 'total' => $money($group->sum('base_amount'))])
                    ->sortByDesc(fn ($c) => (float) $c['total'])
                    ->values(),
            ];
        };

        $newDues = DueRecord::where('account_id', $account->id)
            ->where('direction', 'receivable')
            ->where('currency', $account->base_currency)
            ->whereDate('occurred_at', $today->toDateString())
            ->sum('amount');
        $cash = Wallet::where('account_id', $account->id)
            ->where('type', 'cash')
            ->where('currency', $account->base_currency)
            ->where('is_archived', false)
            ->sum('current_balance');
        $lastStart = $today->startOfMonth()->subMonth();

        return response()->json([
            'this_month' => $month($today->startOfMonth(), $today->endOfMonth()),
            'last_month' => $month($lastStart, $lastStart->endOfMonth()),
            'today' => $month($today, $today) + [
                'date' => $today->toDateString(),
                'new_receivable' => number_format((float) $newDues, 2, '.', ''),
                'cash' => number_format((float) $cash, 2, '.', ''),
            ],
        ]);
    }

    /** Who to ask first: the longest overdue, then the oldest, then the largest. */
    public function dueRanking(Account $account): JsonResponse
    {
        $today = CarbonImmutable::parse(now('Asia/Dhaka')->toDateString());
        $age = fn ($date) => max(0, (int) CarbonImmutable::parse($date->toDateString())->diffInDays($today, false));

        $people = DueRecord::where('account_id', $account->id)
            ->where('direction', 'receivable')
            ->where('currency', $account->base_currency)
            ->with(['person', 'settlements'])
            ->get()
            ->groupBy('person_id')
            ->map(function ($dues) use ($age) {
                $open = $dues->where('status', '!=', 'settled')->sortBy('occurred_at')->values();
                if ($open->isEmpty() || ! $open[0]->person) {
                    return null;
                }
                $lastPaid = $dues->flatMap->settlements->max('settled_at');

                return [
                    'person_id' => $open[0]->person_id,
                    'name' => $open[0]->person->name,
                    'due_id' => $open[0]->id,
                    'remaining' => number_format($open->sum(fn ($d) => (float) $d->remaining_amount), 2, '.', ''),
                    'days_old' => $age($open[0]->occurred_at),
                    'days_overdue' => (int) $open->max(fn ($d) => $d->due_date ? $age($d->due_date) : 0),
                    'last_paid_at' => $lastPaid ? CarbonImmutable::parse($lastPaid)->toDateString() : null,
                ];
            })
            ->filter()
            ->sort(fn ($a, $b) => [$b['days_overdue'], $b['days_old'], (float) $b['remaining']]
                <=> [$a['days_overdue'], $a['days_old'], (float) $a['remaining']])
            ->values()
            ->take(10);

        return response()->json(['data' => $people]);
    }
}
