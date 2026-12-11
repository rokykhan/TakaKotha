<?php

namespace App\Domain;

use App\Models\Account;
use App\Models\Transaction;
use App\Models\Wallet;
use App\Models\WalletTransaction;
use Carbon\Carbon;

class CarryoverService
{
    public function openingBalanceForMonth(Account $account, string $yearMonth, string $mode): string
    {
        if ($mode === 'none') {
            return '0.0000';
        }

        $startOfMonth = Carbon::createFromFormat('Y-m', $yearMonth)->startOfMonth()->toDateString();

        if ($mode === 'wallet_balances') {
            $baseCurrency = strtoupper((string) $account->base_currency);

            $openingSum = (string) (Wallet::where('account_id', $account->id)
                ->where('currency', $baseCurrency)
                ->sum('opening_balance') ?? '0');

            $inSum = (string) (WalletTransaction::where('account_id', $account->id)
                ->where('currency', $baseCurrency)
                ->where('direction', 'in')
                ->whereDate('occurred_at', '<', $startOfMonth)
                ->sum('amount') ?? '0');

            $outSum = (string) (WalletTransaction::where('account_id', $account->id)
                ->where('currency', $baseCurrency)
                ->where('direction', 'out')
                ->whereDate('occurred_at', '<', $startOfMonth)
                ->sum('amount') ?? '0');

            return bcsub(bcadd($openingSum, $inSum, 4), $outSum, 4);
        }

        // net_balance: sum of all prior income minus expense in base currency
        $priorIncome = (string) (Transaction::where('account_id', $account->id)
            ->where('type', 'income')
            ->where('occurred_at', '<', $startOfMonth)
            ->sum('base_amount') ?? '0');
        $priorExpense = (string) (Transaction::where('account_id', $account->id)
            ->where('type', 'expense')
            ->where('occurred_at', '<', $startOfMonth)
            ->sum('base_amount') ?? '0');

        return bcsub($priorIncome, $priorExpense, 4);
    }
}
