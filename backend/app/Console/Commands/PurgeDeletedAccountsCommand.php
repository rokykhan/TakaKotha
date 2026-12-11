<?php

namespace App\Console\Commands;

use App\Models\Account;
use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class PurgeDeletedAccountsCommand extends Command
{
    protected $signature = 'accounts:purge-deleted
                            {--days=30 : Grace period in days before permanent purge}
                            {--dry-run : Report accounts that would be purged without deleting}';

    protected $description = 'Permanently delete user accounts that have remained soft-deleted past the 30-day recovery window, transferring shared accounts to surviving members.';

    public function handle(): int
    {
        $days = max(1, (int) $this->option('days'));
        $dryRun = (bool) $this->option('dry-run');
        $cutoff = now()->subDays($days);

        $users = User::onlyTrashed()
            ->where('deleted_at', '<=', $cutoff)
            ->orderBy('id')
            ->get();

        if ($users->isEmpty()) {
            $this->info('No expired soft-deleted accounts to purge.');
            return self::SUCCESS;
        }

        $count = 0;
        foreach ($users as $user) {
            if ($dryRun) {
                $this->line("Would purge user #{$user->id} ({$user->email}, deleted {$user->deleted_at})");
                $count++;
                continue;
            }

            DB::transaction(function () use ($user) {
                // Transfer ownership of any shared accounts to the highest-privilege surviving member
                // so purging the owner never wipes other members' data.
                $ownedAccounts = Account::where('owner_id', $user->id)->lockForUpdate()->get();
                foreach ($ownedAccounts as $account) {
                    $survivors = $account->members()
                        ->where('users.id', '!=', $user->id)
                        ->whereNull('users.deleted_at')
                        ->get();

                    if ($survivors->isEmpty()) {
                        continue;
                    }

                    $priority = ['admin' => 1, 'editor' => 2, 'viewer' => 3];
                    $nextOwner = $survivors->sortBy(function (User $member) use ($priority) {
                        $rank = $priority[$member->pivot->role] ?? 99;
                        $joined = $member->pivot->created_at?->timestamp ?? PHP_INT_MAX;
                        return [$rank, $joined, $member->id];
                    })->first();

                    if ($nextOwner) {
                        $account->owner_id = $nextOwner->id;
                        $account->save();
                        $account->members()->updateExistingPivot($nextOwner->id, ['role' => 'owner']);
                        $this->line("Transferred account #{$account->id} ({$account->name}) ownership to user #{$nextOwner->id}");
                    }
                }

                if (Schema::hasTable('personal_access_tokens')) {
                    $user->tokens()->delete();
                }
                if (Schema::hasTable('sessions')) {
                    DB::table('sessions')->where('user_id', $user->id)->delete();
                }

                $user->forceDelete();
            });

            $this->info("Purged user #{$user->id} ({$user->email})");
            $count++;
        }

        $this->info($dryRun ? "Dry run complete: {$count} account(s) eligible." : "Purged {$count} account(s).");
        return self::SUCCESS;
    }
}
