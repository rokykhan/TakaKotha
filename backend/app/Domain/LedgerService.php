<?php

namespace App\Domain;

use App\Models\Account;
use App\Models\Category;
use App\Models\DueRecord;
use App\Models\DueSettlement;
use App\Models\SavingsContribution;
use App\Models\SavingsGoal;
use App\Models\Transaction;
use App\Models\User;
use App\Models\Wallet;
use App\Models\WalletTransaction;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class LedgerService
{
    public function createTransaction(Account $account, User $user, array $data): Transaction
    {
        return DB::transaction(function () use ($account, $user, $data) {
            $wallet = $this->lockAccountWallet($account, $data['wallet_id'] ?? null);
            $categoryId = $this->validateAccountCategory($account, $data['category_id'] ?? null);

            $currency = strtoupper($data['currency'] ?? $account->base_currency);
            $rate = $this->resolveTransactionExchangeRate(
                $account,
                $currency,
                $data['exchange_rate'] ?? null
            );
            $amount = $this->formatAmount($data['amount']);
            $baseAmount = bcmul($amount, $rate, 4);

            $walletAmount = $wallet
                ? $this->resolveTransactionWalletAmount($account, $wallet, $currency, $amount, $baseAmount)
                : null;

            $tx = Transaction::create([
                'account_id' => $account->id,
                'type' => $data['type'],
                'amount' => $amount,
                'currency' => $currency,
                'exchange_rate' => $rate,
                'base_amount' => $baseAmount,
                'category_id' => $categoryId,
                'wallet_id' => $wallet?->id,
                'description' => $data['description'] ?? null,
                'receipt_path' => $data['receipt_path'] ?? null,
                'occurred_at' => $data['occurred_at'],
                'created_by' => $user->id,
            ]);

            if ($wallet && $walletAmount !== null) {
                $this->applyWalletDelta($wallet, $data['type'] === 'income' ? 'in' : 'out', $walletAmount);
                $this->recordTransactionWalletEntry($account, $wallet, $tx, $walletAmount);
            }

            return $tx;
        });
    }

    public function updateTransaction(Account $account, Transaction $transaction, array $data): Transaction
    {
        return DB::transaction(function () use ($account, $transaction, $data) {
            $locked = Transaction::where('account_id', $account->id)
                ->where('id', $transaction->id)
                ->lockForUpdate()
                ->firstOrFail();

            $categoryId = $this->validateAccountCategory($account, $data['category_id'] ?? null);
            $newWalletId = isset($data['wallet_id']) && $data['wallet_id'] !== null
                ? (int) $data['wallet_id']
                : null;

            // Lock both old and new wallets in ascending ID order to avoid deadlocks
            $walletIds = array_values(array_unique(array_filter([
                $locked->wallet_id ? (int) $locked->wallet_id : null,
                $newWalletId,
            ])));
            sort($walletIds);

            $lockedWallets = empty($walletIds)
                ? collect()
                : Wallet::where('account_id', $account->id)
                    ->whereIn('id', $walletIds)
                    ->orderBy('id')
                    ->lockForUpdate()
                    ->get()
                    ->keyBy('id');

            $newWallet = null;
            if ($newWalletId !== null) {
                $newWallet = $lockedWallets->get($newWalletId);
                if (! $newWallet) {
                    throw (new ModelNotFoundException())->setModel(Wallet::class, [$newWalletId]);
                }
            }

            $currency = strtoupper($data['currency'] ?? $locked->currency ?? $account->base_currency);
            if ($currency === $account->base_currency) {
                $rate = '1.000000';
            } elseif (array_key_exists('exchange_rate', $data) && $data['exchange_rate'] !== null) {
                $rate = $this->resolveTransactionExchangeRate($account, $currency, $data['exchange_rate']);
            } elseif ($locked->currency === $currency && bccomp((string) $locked->exchange_rate, '0', 6) > 0) {
                $rate = (string) $locked->exchange_rate;
            } else {
                $rate = $this->resolveTransactionExchangeRate($account, $currency, null);
            }
            $amount = $this->formatAmount($data['amount']);
            $baseAmount = bcmul($amount, $rate, 4);

            $newWalletAmount = $newWallet
                ? $this->resolveTransactionWalletAmount($account, $newWallet, $currency, $amount, $baseAmount)
                : null;

            // Reverse previous wallet entries accurately using stored wallet_transactions
            $existingEntries = WalletTransaction::where('account_id', $account->id)
                ->where('source_type', 'transaction')
                ->where('source_id', $locked->id)
                ->lockForUpdate()
                ->get();

            if ($existingEntries->isNotEmpty()) {
                foreach ($existingEntries as $entry) {
                    $oldWallet = $lockedWallets->get($entry->wallet_id)
                        ?? Wallet::where('account_id', $account->id)->where('id', $entry->wallet_id)->lockForUpdate()->first();
                    if ($oldWallet) {
                        $reverseDir = $entry->direction === 'in' ? 'out' : 'in';
                        $this->applyWalletDelta($oldWallet, $reverseDir, (string) $entry->amount);
                    }
                    $entry->delete();
                }
            } elseif ($locked->wallet_id) {
                // Fallback for legacy transactions created without a wallet_transaction row
                $oldWallet = $lockedWallets->get($locked->wallet_id);
                if ($oldWallet) {
                    $reverseDir = $locked->type === 'income' ? 'out' : 'in';
                    $fallbackAmount = $this->legacyTransactionWalletAmount($account, $oldWallet, $locked);
                    $this->applyWalletDelta($oldWallet, $reverseDir, $fallbackAmount);
                }
            }

            $updatePayload = [
                'type' => $data['type'],
                'amount' => $amount,
                'currency' => $currency,
                'exchange_rate' => $rate,
                'base_amount' => $baseAmount,
                'category_id' => $categoryId,
                'wallet_id' => $newWallet?->id,
                'description' => $data['description'] ?? null,
                'occurred_at' => $data['occurred_at'],
            ];
            if (array_key_exists('receipt_path', $data)) {
                $updatePayload['receipt_path'] = $data['receipt_path'];
            }
            $locked->fill($updatePayload)->save();

            if ($newWallet && $newWalletAmount !== null) {
                $this->applyWalletDelta($newWallet, $locked->type === 'income' ? 'in' : 'out', $newWalletAmount);
                $this->recordTransactionWalletEntry($account, $newWallet, $locked, $newWalletAmount);
            }

            return $locked->fresh(['category', 'wallet']);
        });
    }

    public function deleteTransaction(Account $account, Transaction $transaction): void
    {
        DB::transaction(function () use ($account, $transaction) {
            $locked = Transaction::where('account_id', $account->id)
                ->where('id', $transaction->id)
                ->lockForUpdate()
                ->firstOrFail();

            $existingEntries = WalletTransaction::where('account_id', $account->id)
                ->where('source_type', 'transaction')
                ->where('source_id', $locked->id)
                ->lockForUpdate()
                ->get();

            if ($existingEntries->isNotEmpty()) {
                foreach ($existingEntries as $entry) {
                    $wallet = Wallet::where('account_id', $account->id)
                        ->where('id', $entry->wallet_id)
                        ->lockForUpdate()
                        ->first();
                    if ($wallet) {
                        $reverseDir = $entry->direction === 'in' ? 'out' : 'in';
                        $this->applyWalletDelta($wallet, $reverseDir, (string) $entry->amount);
                    }
                    $entry->delete();
                }
            } elseif ($locked->wallet_id) {
                $wallet = Wallet::where('account_id', $account->id)
                    ->where('id', $locked->wallet_id)
                    ->lockForUpdate()
                    ->first();
                if ($wallet) {
                    $reverseDir = $locked->type === 'income' ? 'out' : 'in';
                    $fallbackAmount = $this->legacyTransactionWalletAmount($account, $wallet, $locked);
                    $this->applyWalletDelta($wallet, $reverseDir, $fallbackAmount);
                }
            }

            $locked->delete();
        });
    }

    public function restoreTransaction(Account $account, int $transactionId): Transaction
    {
        return DB::transaction(function () use ($account, $transactionId) {
            $tx = Transaction::onlyTrashed()
                ->where('account_id', $account->id)
                ->where('id', $transactionId)
                ->lockForUpdate()
                ->firstOrFail();

            $tx->restore();

            if ($tx->wallet_id) {
                $wallet = Wallet::where('account_id', $account->id)
                    ->where('id', $tx->wallet_id)
                    ->lockForUpdate()
                    ->first();

                if ($wallet) {
                    $walletAmount = $this->legacyTransactionWalletAmount($account, $wallet, $tx);
                    $dir = $tx->type === 'income' ? 'in' : 'out';
                    $this->applyWalletDelta($wallet, $dir, $walletAmount);
                    $this->recordTransactionWalletEntry($account, $wallet, $tx, $walletAmount);
                }
            }

            return $tx->fresh(['category', 'wallet']);
        });
    }

    public function forceDeleteTransaction(Account $account, int $transactionId): void
    {
        DB::transaction(function () use ($account, $transactionId) {
            $tx = Transaction::onlyTrashed()
                ->where('account_id', $account->id)
                ->where('id', $transactionId)
                ->lockForUpdate()
                ->firstOrFail();

            WalletTransaction::where('account_id', $account->id)
                ->where('source_type', 'transaction')
                ->where('source_id', $tx->id)
                ->delete();

            if ($tx->receipt_path && Storage::disk('local')->exists($tx->receipt_path)) {
                Storage::disk('local')->delete($tx->receipt_path);
            }

            $tx->forceDelete();
        });
    }

    /**
     * @param  array<int, int>  $transactionIds
     */
    public function bulkDeleteTransactions(Account $account, array $transactionIds): int
    {
        return DB::transaction(function () use ($account, $transactionIds) {
            $ids = array_values(array_unique(array_map('intval', $transactionIds)));
            if (empty($ids)) {
                return 0;
            }

            $txs = Transaction::where('account_id', $account->id)
                ->whereIn('id', $ids)
                ->lockForUpdate()
                ->get();

            foreach ($txs as $tx) {
                $this->deleteTransaction($account, $tx);
            }

            return $txs->count();
        });
    }

    public function transfer(
        Account $account,
        int $fromWalletId,
        int $toWalletId,
        string $amount,
        ?string $note = null,
        ?string $occurredAt = null,
        ?string $exchangeRate = null
    ): array {
        if ($fromWalletId === $toWalletId) {
            throw ValidationException::withMessages([
                'to_wallet_id' => ['উৎস ও গন্তব্য ওয়ালেট একই হতে পারবে না।'],
            ]);
        }

        $debitAmount = $this->formatAmount($amount);
        if (bccomp($debitAmount, '0', 4) <= 0) {
            throw ValidationException::withMessages([
                'amount' => ['পরিমাণ ০ এর বেশি হতে হবে।'],
            ]);
        }

        return DB::transaction(function () use ($account, $fromWalletId, $toWalletId, $debitAmount, $note, $occurredAt, $exchangeRate) {
            $ids = [$fromWalletId, $toWalletId];
            sort($ids);

            $locked = Wallet::query()
                ->where('account_id', $account->id)
                ->whereIn('id', $ids)
                ->orderBy('id')
                ->lockForUpdate()
                ->get()
                ->keyBy('id');

            $from = $locked->get($fromWalletId);
            $to = $locked->get($toWalletId);

            if (! $from || ! $to) {
                throw ValidationException::withMessages([
                    'wallet_id' => ['নির্বাচিত ওয়ালেট এই অ্যাকাউন্টের অন্তর্ভুক্ত নয়।'],
                ]);
            }

            $creditAmount = $debitAmount;
            $rateUsed = '1.000000';

            if ($from->currency !== $to->currency) {
                if ($exchangeRate === null || bccomp((string) $exchangeRate, '0', 6) <= 0) {
                    throw ValidationException::withMessages([
                        'exchange_rate' => ['ভিন্ন মুদ্রার ওয়ালেটে ট্রান্সফারের জন্য সঠিক বিনিময় হার (exchange_rate) আবশ্যক।'],
                    ]);
                }
                $rateUsed = $this->formatRate($exchangeRate);
                $creditAmount = bcmul($debitAmount, $rateUsed, 4);
                if (bccomp($creditAmount, '0', 4) <= 0) {
                    throw ValidationException::withMessages([
                        'exchange_rate' => ['রূপান্তরিত পরিমাণ ০ এর বেশি হতে হবে।'],
                    ]);
                }
            }

            $groupId = (string) Str::uuid();
            $timestamp = $occurredAt ?: now()->toDateTimeString();

            $this->applyWalletDelta($from, 'out', $debitAmount);
            $this->applyWalletDelta($to, 'in', $creditAmount);

            $outNote = $note ?: ($from->currency !== $to->currency
                ? "Transfer to {$to->name} (@ {$rateUsed})"
                : "Transfer to {$to->name}");
            $inNote = $note ?: ($from->currency !== $to->currency
                ? "Transfer from {$from->name} (@ {$rateUsed})"
                : "Transfer from {$from->name}");

            $outTx = WalletTransaction::create([
                'account_id' => $account->id,
                'wallet_id' => $from->id,
                'direction' => 'out',
                'amount' => $debitAmount,
                'currency' => $from->currency,
                'source_type' => 'transfer',
                'transfer_group_id' => $groupId,
                'note' => $outNote,
                'occurred_at' => $timestamp,
            ]);

            $inTx = WalletTransaction::create([
                'account_id' => $account->id,
                'wallet_id' => $to->id,
                'direction' => 'in',
                'amount' => $creditAmount,
                'currency' => $to->currency,
                'source_type' => 'transfer',
                'transfer_group_id' => $groupId,
                'note' => $inNote,
                'occurred_at' => $timestamp,
            ]);

            return [
                'transfer_group_id' => $groupId,
                'exchange_rate' => $rateUsed,
                'debit_amount' => $debitAmount,
                'credit_amount' => $creditAmount,
                'from_wallet' => $from,
                'to_wallet' => $to,
                'out_transaction' => $outTx,
                'in_transaction' => $inTx,
            ];
        });
    }

    public function settleDue(Account $account, DueRecord $due, string $amount, ?int $walletId = null): DueRecord
    {
        return DB::transaction(function () use ($account, $due, $amount, $walletId) {
            $locked = DueRecord::where('account_id', $account->id)
                ->where('id', $due->id)
                ->lockForUpdate()
                ->firstOrFail();

            $remaining = bcsub((string) $locked->amount, (string) $locked->settled_amount, 4);
            $pay = $this->formatAmount($amount);

            if (bccomp($pay, '0', 4) <= 0) {
                throw ValidationException::withMessages([
                    'amount' => ['পরিমাণ ০ এর বেশি হতে হবে।'],
                ]);
            }

            if (bccomp($pay, $remaining, 4) > 0) {
                throw ValidationException::withMessages([
                    'amount' => ['বাকি পরিমাণের চেয়ে বেশি পরিশোধ করা যাবে না।'],
                ]);
            }

            $wallet = $this->lockAccountWallet($account, $walletId);
            if ($wallet && $wallet->currency !== $locked->currency) {
                throw ValidationException::withMessages([
                    'wallet_id' => ["ওয়ালেটের মুদ্রা ({$wallet->currency}) বকেয়ার মুদ্রার ({$locked->currency}) সাথে মিলতে হবে।"],
                ]);
            }

            $locked->settled_amount = bcadd((string) $locked->settled_amount, $pay, 4);
            $locked->status = bccomp((string) $locked->settled_amount, (string) $locked->amount, 4) >= 0
                ? 'settled'
                : 'partial';
            $locked->save();

            DueSettlement::create([
                'due_record_id' => $locked->id,
                'wallet_id' => $wallet?->id,
                'amount' => $pay,
                'settled_at' => now(),
            ]);

            if ($wallet) {
                $dir = $locked->direction === 'receivable' ? 'in' : 'out';
                $this->applyWalletDelta($wallet, $dir, $pay);

                WalletTransaction::create([
                    'account_id' => $account->id,
                    'wallet_id' => $wallet->id,
                    'direction' => $dir,
                    'amount' => $pay,
                    'currency' => $wallet->currency,
                    'source_type' => 'due_settlement',
                    'source_id' => $locked->id,
                    'note' => 'Due settlement',
                    'occurred_at' => now(),
                ]);
            }

            return $locked->fresh('person');
        });
    }

    public function deleteDue(Account $account, DueRecord $due): void
    {
        DB::transaction(function () use ($account, $due) {
            $locked = DueRecord::where('account_id', $account->id)
                ->where('id', $due->id)
                ->lockForUpdate()
                ->firstOrFail();

            $walletEntries = WalletTransaction::where('account_id', $account->id)
                ->where('source_type', 'due_settlement')
                ->where('source_id', $locked->id)
                ->lockForUpdate()
                ->get();

            if ($walletEntries->isNotEmpty()) {
                foreach ($walletEntries as $entry) {
                    $wallet = Wallet::where('account_id', $account->id)
                        ->where('id', $entry->wallet_id)
                        ->lockForUpdate()
                        ->first();
                    if ($wallet) {
                        $reverseDir = $entry->direction === 'in' ? 'out' : 'in';
                        $this->applyWalletDelta($wallet, $reverseDir, (string) $entry->amount);
                    }
                    $entry->delete();
                }
            } else {
                // Fallback for legacy settlements missing wallet_transactions rows
                $settlements = DueSettlement::where('due_record_id', $locked->id)
                    ->whereNotNull('wallet_id')
                    ->get();
                foreach ($settlements as $settlement) {
                    $wallet = Wallet::where('account_id', $account->id)
                        ->where('id', $settlement->wallet_id)
                        ->lockForUpdate()
                        ->first();
                    if ($wallet) {
                        $reverseDir = $locked->direction === 'receivable' ? 'out' : 'in';
                        $this->applyWalletDelta($wallet, $reverseDir, (string) $settlement->amount);
                    }
                }
            }

            $locked->delete();
        });
    }

    public function contributeSaving(Account $account, SavingsGoal $goal, string $type, string $amount, ?int $walletId = null): SavingsGoal
    {
        return DB::transaction(function () use ($account, $goal, $type, $amount, $walletId) {
            $locked = SavingsGoal::where('account_id', $account->id)
                ->where('id', $goal->id)
                ->lockForUpdate()
                ->firstOrFail();

            $amt = $this->formatAmount($amount);
            if (bccomp($amt, '0', 4) <= 0) {
                throw ValidationException::withMessages([
                    'amount' => ['পরিমাণ ০ এর বেশি হতে হবে।'],
                ]);
            }

            if ($type === 'withdraw' && bccomp($amt, (string) $locked->current_amount, 4) > 0) {
                throw ValidationException::withMessages([
                    'amount' => ['সঞ্চয়ের বর্তমান পরিমাণের চেয়ে বেশি উত্তোলন করা যাবে না।'],
                ]);
            }

            $wallet = $this->lockAccountWallet($account, $walletId);
            if ($wallet && $wallet->currency !== $locked->currency) {
                throw ValidationException::withMessages([
                    'wallet_id' => ["ওয়ালেটের মুদ্রা ({$wallet->currency}) সঞ্চয়ের মুদ্রার ({$locked->currency}) সাথে মিলতে হবে।"],
                ]);
            }

            $locked->current_amount = $type === 'deposit'
                ? bcadd((string) $locked->current_amount, $amt, 4)
                : bcsub((string) $locked->current_amount, $amt, 4);
            $locked->save();

            if ($wallet) {
                $dir = $type === 'deposit' ? 'out' : 'in';
                $this->applyWalletDelta($wallet, $dir, $amt);

                WalletTransaction::create([
                    'account_id' => $account->id,
                    'wallet_id' => $wallet->id,
                    'direction' => $dir,
                    'amount' => $amt,
                    'currency' => $wallet->currency,
                    'source_type' => 'savings',
                    'source_id' => $locked->id,
                    'note' => "Savings: {$locked->name}",
                    'occurred_at' => now(),
                ]);
            }

            SavingsContribution::create([
                'savings_goal_id' => $locked->id,
                'wallet_id' => $wallet?->id,
                'type' => $type,
                'amount' => $amt,
                'occurred_at' => now(),
            ]);

            return $locked->fresh();
        });
    }

    public function deleteSavingsGoal(Account $account, SavingsGoal $goal): void
    {
        DB::transaction(function () use ($account, $goal) {
            $locked = SavingsGoal::where('account_id', $account->id)
                ->where('id', $goal->id)
                ->lockForUpdate()
                ->firstOrFail();

            $walletEntries = WalletTransaction::where('account_id', $account->id)
                ->where('source_type', 'savings')
                ->where('source_id', $locked->id)
                ->lockForUpdate()
                ->get();

            if ($walletEntries->isNotEmpty()) {
                foreach ($walletEntries as $entry) {
                    $wallet = Wallet::where('account_id', $account->id)
                        ->where('id', $entry->wallet_id)
                        ->lockForUpdate()
                        ->first();
                    if ($wallet) {
                        $reverseDir = $entry->direction === 'in' ? 'out' : 'in';
                        $this->applyWalletDelta($wallet, $reverseDir, (string) $entry->amount);
                    }
                    $entry->delete();
                }
            } else {
                // Fallback for legacy contributions missing wallet_transactions rows
                $contributions = SavingsContribution::where('savings_goal_id', $locked->id)
                    ->whereNotNull('wallet_id')
                    ->get();
                foreach ($contributions as $contribution) {
                    $wallet = Wallet::where('account_id', $account->id)
                        ->where('id', $contribution->wallet_id)
                        ->lockForUpdate()
                        ->first();
                    if ($wallet) {
                        $reverseDir = $contribution->type === 'deposit' ? 'in' : 'out';
                        $this->applyWalletDelta($wallet, $reverseDir, (string) $contribution->amount);
                    }
                }
            }

            $locked->delete();
        });
    }

    public function deleteWallet(Account $account, Wallet $wallet): void
    {
        DB::transaction(function () use ($account, $wallet) {
            $locked = Wallet::where('account_id', $account->id)
                ->where('id', $wallet->id)
                ->lockForUpdate()
                ->firstOrFail();

            if (bccomp((string) $locked->current_balance, '0', 4) !== 0) {
                throw ValidationException::withMessages([
                    'wallet' => ['ওয়ালেটে ব্যালেন্স থাকা অবস্থায় মুছে ফেলা যাবে না। প্রথমে ব্যালেন্স ট্রান্সফার করে ০ করুন।'],
                ]);
            }

            $hasLinks = Transaction::where('account_id', $account->id)->where('wallet_id', $locked->id)->exists()
                || WalletTransaction::where('account_id', $account->id)->where('wallet_id', $locked->id)->exists()
                || DueSettlement::where('wallet_id', $locked->id)->exists()
                || SavingsContribution::where('wallet_id', $locked->id)->exists();

            if ($hasLinks) {
                throw ValidationException::withMessages([
                    'wallet' => ['এই ওয়ালেটের সাথে লেনদেন বা ইতিহাস যুক্ত থাকায় এটি মুছে ফেলা যাবে না।'],
                ]);
            }

            $locked->delete();
        });
    }

    public function setWalletArchived(Account $account, Wallet $wallet, bool $archived): Wallet
    {
        return DB::transaction(function () use ($account, $wallet, $archived) {
            $locked = Wallet::where('account_id', $account->id)
                ->where('id', $wallet->id)
                ->lockForUpdate()
                ->firstOrFail();

            $locked->is_archived = $archived;
            $locked->save();

            return $locked;
        });
    }

    public function walletTotals(Account $account, bool $includeArchived = false): array
    {
        $query = Wallet::where('account_id', $account->id)->orderBy('id');
        if (! $includeArchived) {
            $query->where('is_archived', false);
        }
        $wallets = $query->get();

        $byCurrency = [];
        foreach ($wallets as $w) {
            $cur = strtoupper((string) $w->currency);
            $byCurrency[$cur] = bcadd($byCurrency[$cur] ?? '0.0000', (string) $w->current_balance, 4);
        }

        $currencies = array_keys($byCurrency);
        $mixed = count($currencies) > 1;
        $totalBalance = $mixed
            ? null
            : (count($currencies) === 1 ? $byCurrency[$currencies[0]] : '0.0000');

        return [
            'wallets' => $wallets,
            'totals_by_currency' => $byCurrency,
            'mixed_currencies' => $mixed,
            'total_balance' => $totalBalance,
        ];
    }

    /**
     * Audit an account for ledger drift and optionally repair it atomically.
     *
     * @return array{account_id: int, issues: array<int, array<string, mixed>>, repaired: int}
     */
    public function auditAccount(Account $account, bool $repair = false): array
    {
        $issues = [];
        $repaired = 0;

        $runner = function () use ($account, $repair, &$issues, &$repaired) {
            // 1. Check transaction <-> wallet_transactions consistency
            $txs = Transaction::where('account_id', $account->id)->get()->keyBy('id');
            $wtRows = WalletTransaction::where('account_id', $account->id)
                ->where('source_type', 'transaction')
                ->get();

            $wtByTxId = $wtRows->groupBy('source_id');

            foreach ($wtRows as $wt) {
                if (! $txs->has($wt->source_id)) {
                    $issues[] = [
                        'type' => 'orphaned_wallet_transaction',
                        'entity_id' => $wt->id,
                        'detail' => "WalletTransaction #{$wt->id} references missing/deleted transaction #{$wt->source_id}",
                    ];
                    if ($repair) {
                        $wt->delete();
                        $repaired++;
                    }
                }
            }

            foreach ($txs as $tx) {
                $linked = $wtByTxId->get($tx->id, collect());
                if (! $tx->wallet_id) {
                    if ($linked->isNotEmpty()) {
                        $issues[] = [
                            'type' => 'extra_wallet_transaction',
                            'entity_id' => $tx->id,
                            'detail' => "Transaction #{$tx->id} has no wallet_id but has {$linked->count()} wallet_transactions",
                        ];
                        if ($repair) {
                            WalletTransaction::whereIn('id', $linked->pluck('id'))->delete();
                            $repaired++;
                        }
                    }
                    continue;
                }

                $wallet = Wallet::where('account_id', $account->id)->find($tx->wallet_id);
                if (! $wallet) {
                    continue;
                }

                $expectedDir = $tx->type === 'income' ? 'in' : 'out';
                $expectedAmt = $this->legacyTransactionWalletAmount($account, $wallet, $tx);

                $matches = $linked->count() === 1
                    && (int) $linked[0]->wallet_id === (int) $wallet->id
                    && $linked[0]->direction === $expectedDir
                    && bccomp((string) $linked[0]->amount, $expectedAmt, 4) === 0;

                if (! $matches) {
                    $issues[] = [
                        'type' => 'mismatched_wallet_transaction',
                        'entity_id' => $tx->id,
                        'detail' => "Transaction #{$tx->id} wallet history out of sync",
                    ];
                    if ($repair) {
                        if ($linked->isNotEmpty()) {
                            WalletTransaction::whereIn('id', $linked->pluck('id'))->delete();
                        }
                        $this->recordTransactionWalletEntry($account, $wallet, $tx, $expectedAmt);
                        $repaired++;
                    }
                }
            }

            // 2. Check wallet current_balance against opening_balance + in - out
            $wallets = Wallet::where('account_id', $account->id)->lockForUpdate()->get();
            foreach ($wallets as $wallet) {
                $inSum = (string) (WalletTransaction::where('account_id', $account->id)
                    ->where('wallet_id', $wallet->id)
                    ->where('direction', 'in')
                    ->sum('amount') ?? '0');
                $outSum = (string) (WalletTransaction::where('account_id', $account->id)
                    ->where('wallet_id', $wallet->id)
                    ->where('direction', 'out')
                    ->sum('amount') ?? '0');

                $expected = bcsub(bcadd((string) $wallet->opening_balance, $inSum, 4), $outSum, 4);
                if (bccomp((string) $wallet->current_balance, $expected, 4) !== 0) {
                    $issues[] = [
                        'type' => 'wallet_balance_drift',
                        'entity_id' => $wallet->id,
                        'detail' => "Wallet '{$wallet->name}' (#{$wallet->id}): stored={$wallet->current_balance}, expected={$expected}",
                        'stored' => (string) $wallet->current_balance,
                        'expected' => $expected,
                    ];
                    if ($repair) {
                        $wallet->current_balance = $expected;
                        $wallet->save();
                        $repaired++;
                    }
                }
            }

            // 3. Check savings goal balances against contributions
            $goals = SavingsGoal::where('account_id', $account->id)->lockForUpdate()->get();
            foreach ($goals as $goal) {
                $deposits = (string) (SavingsContribution::where('savings_goal_id', $goal->id)
                    ->where('type', 'deposit')
                    ->sum('amount') ?? '0');
                $withdrawals = (string) (SavingsContribution::where('savings_goal_id', $goal->id)
                    ->where('type', 'withdraw')
                    ->sum('amount') ?? '0');
                $expected = bcsub($deposits, $withdrawals, 4);

                if (bccomp((string) $goal->current_amount, $expected, 4) !== 0) {
                    $issues[] = [
                        'type' => 'savings_balance_drift',
                        'entity_id' => $goal->id,
                        'detail' => "SavingsGoal '{$goal->name}' (#{$goal->id}): stored={$goal->current_amount}, expected={$expected}",
                        'stored' => (string) $goal->current_amount,
                        'expected' => $expected,
                    ];
                    if ($repair) {
                        $goal->current_amount = $expected;
                        $goal->save();
                        $repaired++;
                    }
                }
            }

            // 4. Check due record settled_amount and status against due_settlements
            $dues = DueRecord::where('account_id', $account->id)->lockForUpdate()->get();
            foreach ($dues as $due) {
                $expectedSettled = number_format((float) (DueSettlement::where('due_record_id', $due->id)->sum('amount') ?? 0), 4, '.', '');
                $expectedStatus = bccomp($expectedSettled, '0', 4) <= 0
                    ? 'open'
                    : (bccomp($expectedSettled, (string) $due->amount, 4) >= 0 ? 'settled' : 'partial');

                if (bccomp((string) $due->settled_amount, $expectedSettled, 4) !== 0 || $due->status !== $expectedStatus) {
                    $issues[] = [
                        'type' => 'due_settlement_drift',
                        'entity_id' => $due->id,
                        'detail' => "DueRecord #{$due->id}: stored={$due->settled_amount}/{$due->status}, expected={$expectedSettled}/{$expectedStatus}",
                    ];
                    if ($repair) {
                        $due->settled_amount = $expectedSettled;
                        $due->status = $expectedStatus;
                        $due->save();
                        $repaired++;
                    }
                }
            }
        };

        if ($repair) {
            DB::transaction($runner);
        } else {
            $runner();
        }

        return [
            'account_id' => $account->id,
            'issues' => $issues,
            'repaired' => $repaired,
        ];
    }

    private function lockAccountWallet(Account $account, mixed $walletId): ?Wallet
    {
        if ($walletId === null || $walletId === '') {
            return null;
        }

        return Wallet::where('account_id', $account->id)
            ->where('id', (int) $walletId)
            ->lockForUpdate()
            ->firstOrFail();
    }

    private function validateAccountCategory(Account $account, mixed $categoryId): ?int
    {
        if ($categoryId === null || $categoryId === '') {
            return null;
        }

        $category = Category::where('account_id', $account->id)->findOrFail((int) $categoryId);

        return $category->id;
    }

    private function applyWalletDelta(Wallet $wallet, string $direction, string $amount): void
    {
        $wallet->current_balance = $direction === 'in'
            ? bcadd((string) $wallet->current_balance, $amount, 4)
            : bcsub((string) $wallet->current_balance, $amount, 4);
        $wallet->save();
    }

    private function recordTransactionWalletEntry(Account $account, Wallet $wallet, Transaction $tx, string $walletAmount): WalletTransaction
    {
        return WalletTransaction::create([
            'account_id' => $account->id,
            'wallet_id' => $wallet->id,
            'direction' => $tx->type === 'income' ? 'in' : 'out',
            'amount' => $walletAmount,
            'currency' => $wallet->currency,
            'source_type' => 'transaction',
            'source_id' => $tx->id,
            'note' => $tx->description,
            'occurred_at' => $tx->occurred_at,
        ]);
    }

    private function resolveTransactionExchangeRate(Account $account, string $currency, mixed $rawRate): string
    {
        if ($currency === strtoupper((string) $account->base_currency)) {
            return '1.000000';
        }

        if ($rawRate === null || $rawRate === '' || bccomp((string) $rawRate, '0', 6) <= 0) {
            throw ValidationException::withMessages([
                'exchange_rate' => ["ভিন্ন মুদ্রার ({$currency}) লেনদেনের জন্য সঠিক বিনিময় হার (exchange_rate) আবশ্যক।"],
            ]);
        }

        return $this->formatRate($rawRate);
    }

    private function resolveTransactionWalletAmount(
        Account $account,
        Wallet $wallet,
        string $txCurrency,
        string $amount,
        string $baseAmount
    ): string {
        if ($txCurrency === $wallet->currency) {
            return $amount;
        }

        if ($wallet->currency === $account->base_currency) {
            return $baseAmount;
        }

        throw ValidationException::withMessages([
            'wallet_id' => ["নির্বাচিত ওয়ালেটের মুদ্রা ({$wallet->currency}) লেনদেনের মুদ্রা ({$txCurrency}) বা অ্যাকাউন্টের মূল মুদ্রা ({$account->base_currency}) এর সাথে মিলতে হবে।"],
        ]);
    }

    private function legacyTransactionWalletAmount(Account $account, Wallet $wallet, Transaction $tx): string
    {
        if ($tx->currency === $wallet->currency) {
            return (string) $tx->amount;
        }

        if ($wallet->currency === $account->base_currency) {
            return (string) $tx->base_amount;
        }

        return (string) $tx->amount;
    }

    private function formatAmount(mixed $amount): string
    {
        return number_format((float) $amount, 4, '.', '');
    }

    private function formatRate(mixed $rate): string
    {
        return number_format((float) $rate, 6, '.', '');
    }
}
