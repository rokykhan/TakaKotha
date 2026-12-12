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

