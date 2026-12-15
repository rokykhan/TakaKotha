<?php

namespace App\Http\Controllers\Api\V1;

use App\Domain\CarryoverService;
use App\Domain\IdempotencyService;
use App\Domain\LedgerService;
use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\Category;
use App\Models\Transaction;
use App\Models\WalletTransaction;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

class TransactionController extends Controller
{
    public function dashboard(Request $request, Account $account, CarryoverService $carryover): JsonResponse
    {
        $tz = $request->user()?->preferences?->timezone ?: (string) config('app.display_timezone', 'Asia/Dhaka');
        $scope = (string) $request->query('scope', 'month');
        if (! in_array($scope, ['today', 'month', 'all'], true)) {
            $scope = 'month';
        }

        $month = $request->query('month', now($tz)->format('Y-m'));
        $today = now($tz)->toDateString();
        $start = $scope === 'today'
            ? $today
            : Carbon::createFromFormat('Y-m', $month)->startOfMonth()->toDateString();
        $end = $scope === 'today'
            ? $today
            : Carbon::createFromFormat('Y-m', $month)->endOfMonth()->toDateString();

        $settings = $account->settings;
        $mode = $settings?->carryover_mode ?? 'net_balance';
        $openingBalance = $scope === 'month'
            ? $carryover->openingBalanceForMonth($account, $month, $mode)
            : '0.0000';

        $incomeQuery = Transaction::where('account_id', $account->id)->where('type', 'income');
        $expenseQuery = Transaction::where('account_id', $account->id)->where('type', 'expense');
        if ($scope !== 'all') {
            $incomeQuery->whereBetween('occurred_at', [$start, $end]);
            $expenseQuery->whereBetween('occurred_at', [$start, $end]);
        }

        $periodIncome = (string) ($incomeQuery->sum('base_amount') ?? '0');
        $periodExpense = (string) ($expenseQuery->sum('base_amount') ?? '0');

        $netBalance = bcsub($periodIncome, $periodExpense, 4);

        $periodWalletIn = '0.0000';
        $periodWalletOut = '0.0000';
        if ($mode === 'wallet_balances' && $scope === 'month') {
            $baseCurrency = strtoupper((string) $account->base_currency);
            $periodWalletIn = (string) (WalletTransaction::where('account_id', $account->id)
                ->where('currency', $baseCurrency)
                ->where('direction', 'in')
                ->whereDate('occurred_at', '>=', $start)
                ->whereDate('occurred_at', '<=', $end)
                ->sum('amount') ?? '0');
            $periodWalletOut = (string) (WalletTransaction::where('account_id', $account->id)
                ->where('currency', $baseCurrency)
                ->where('direction', 'out')
                ->whereDate('occurred_at', '>=', $start)
                ->whereDate('occurred_at', '<=', $end)
                ->sum('amount') ?? '0');
            // In wallet_balances mode, closing_balance MUST match next month's opening_balance
            // (including due settlements, savings transfers, and wallet-linked transactions).
            $closingBalance = bcsub(bcadd($openingBalance, $periodWalletIn, 4), $periodWalletOut, 4);
        } else {
            $closingBalance = bcadd($openingBalance, $netBalance, 4);
        }

        $walletNet = bcsub($periodWalletIn, $periodWalletOut, 4);
        $periodAdjustments = ($mode === 'wallet_balances' && $scope === 'month')
            ? bcsub($walletNet, $netBalance, 4)
            : '0.0000';

        $query = Transaction::where('account_id', $account->id)
            ->with(['category', 'wallet']);

        if ($scope !== 'all') {
            $query->whereBetween('occurred_at', [$start, $end]);
        }

        if ($type = $request->query('type')) {
            $query->where('type', $type);
        }
        if ($categoryId = $request->query('category_id')) {
            $query->where('category_id', $categoryId);
        }
        if ($walletId = $request->query('wallet_id')) {
            $query->where('wallet_id', $walletId);
        }
        if ($q = trim((string) $request->query('q', ''))) {
            $query->where('description', 'like', "%{$q}%");
        }

        $paginated = $query->orderByDesc('occurred_at')->orderByDesc('id')->paginate(50);

        return response()->json([
            'month' => $month,
            'carryover_mode' => $mode,
            'opening_balance' => $openingBalance,
            'total_income' => $periodIncome,
            'total_expense' => $periodExpense,
            'net_balance' => $netBalance,
            'closing_balance' => $closingBalance,
            'period_wallet_in' => $periodWalletIn,
            'period_wallet_out' => $periodWalletOut,
            'period_adjustments' => $periodAdjustments,
            'transaction_count' => $paginated->total(),
            'category_breakdown' => [],
            'transactions' => [
                'data' => $paginated->items(),
                'current_page' => $paginated->currentPage(),
                'last_page' => $paginated->lastPage(),
                'total' => $paginated->total(),
            ],
        ]);
    }

