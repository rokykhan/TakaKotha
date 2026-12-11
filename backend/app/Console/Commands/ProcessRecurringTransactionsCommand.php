<?php

namespace App\Console\Commands;

use App\Domain\LedgerService;
use App\Models\Account;
use App\Models\RecurringTransaction;
use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class ProcessRecurringTransactionsCommand extends Command
{
    protected $signature = 'recurring:process {--date= : Override run date (YYYY-MM-DD)}';

    protected $description = 'Create due recurring income/expense transactions atomically.';

    public function handle(LedgerService $ledger): int
    {
        $tz = (string) config('app.display_timezone', 'Asia/Dhaka');
        $today = $this->option('date') ?: now($tz)->toDateString();

        $dueRules = RecurringTransaction::query()
            ->where('is_active', true)
            ->whereDate('next_run_date', '<=', $today)
            ->orderBy('id')
            ->get();

        $createdCount = 0;

        foreach ($dueRules as $rule) {
            DB::transaction(function () use ($rule, $ledger, $today, &$createdCount) {
                $locked = RecurringTransaction::where('id', $rule->id)
                    ->where('is_active', true)
                    ->lockForUpdate()
                    ->first();

                if (! $locked || $locked->next_run_date->toDateString() > $today) {
                    return;
                }

                $account = Account::find($locked->account_id);
                if (! $account) {
                    return;
                }

                $creator = ($locked->created_by ? User::find($locked->created_by) : null)
                    ?? $account->owner;
                if (! $creator) {
                    return;
                }

                $ledger->createTransaction($account, $creator, [
                    'type' => $locked->type,
                    'amount' => (string) $locked->amount,
                    'currency' => $locked->currency,
                    'exchange_rate' => (string) $locked->exchange_rate,
                    'category_id' => $locked->category_id,
                    'wallet_id' => $locked->wallet_id,
                    'description' => $locked->description,
                    'occurred_at' => $locked->next_run_date->toDateString(),
                ]);

                $locked->last_run_at = now();
                $locked->next_run_date = $locked->advanceNextRunDate();
                if ($locked->end_date && $locked->next_run_date->gt($locked->end_date)) {
                    $locked->is_active = false;
                }
                $locked->save();
                $createdCount++;
            });
        }

        $this->info("Processed {$createdCount} recurring transaction(s).");
        return self::SUCCESS;
    }
}
