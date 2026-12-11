<?php

namespace App\Console\Commands;

use App\Domain\LedgerService;
use App\Models\Account;
use Illuminate\Console\Command;

class ReconcileLedgerCommand extends Command
{
    protected $signature = 'ledger:reconcile
                            {--account= : Limit check to a single account ID}
                            {--fix : Repair detected drift atomically}';

    protected $description = 'Find and optionally repair drifted wallet, savings, due, and transaction-history balances.';

    public function handle(LedgerService $ledger): int
    {
        $accountId = $this->option('account');
        $fix = (bool) $this->option('fix');

        $query = Account::query()->orderBy('id');
        if ($accountId !== null && $accountId !== '') {
            $query->where('id', (int) $accountId);
        }

        $accounts = $query->get();
        if ($accounts->isEmpty()) {
            $this->warn('No matching accounts found.');
            return self::SUCCESS;
        }

        $totalIssues = 0;
        $totalRepaired = 0;

        foreach ($accounts as $account) {
            $result = $ledger->auditAccount($account, $fix);
            $count = count($result['issues']);
            if ($count === 0) {
                $this->line("Account #{$account->id} ({$account->name}): OK");
                continue;
            }

            $totalIssues += $count;
            $totalRepaired += $result['repaired'];

            $this->warn("Account #{$account->id} ({$account->name}): {$count} issue(s) found");
            foreach ($result['issues'] as $issue) {
                $this->line("  - [{$issue['type']}] {$issue['detail']}");
            }

            if ($fix) {
                $this->info("  Repaired {$result['repaired']} issue(s).");
            }
        }

        if ($totalIssues > 0 && ! $fix) {
            $this->error("Total drift issues found: {$totalIssues}. Re-run with --fix to repair.");
            return self::FAILURE;
        }

        $this->info($fix ? "Reconciliation complete. Repaired {$totalRepaired} issue(s)." : 'All checked accounts are consistent.');
        return self::SUCCESS;
    }
}
