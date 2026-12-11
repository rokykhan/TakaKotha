<?php

namespace App\Console\Commands;

use App\Models\GeneratedReport;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Storage;

class CleanupExpiredReportsCommand extends Command
{
    protected $signature = 'reports:cleanup
                            {--dry-run : List expired reports without deleting}';

    protected $description = 'Delete expired generated PDF reports from storage and database.';

    public function handle(): int
    {
        $dryRun = (bool) $this->option('dry-run');

        $expired = GeneratedReport::query()
            ->whereNotNull('expires_at')
            ->where('expires_at', '<=', now())
            ->orderBy('id')
            ->get();

        if ($expired->isEmpty()) {
            $this->info('No expired PDF reports found.');
            return self::SUCCESS;
        }

        $deleted = 0;
        foreach ($expired as $report) {
            if ($dryRun) {
                $this->line("Would delete report #{$report->id} ({$report->file_path})");
                $deleted++;
                continue;
            }

            if ($report->file_path && Storage::disk('local')->exists($report->file_path)) {
                Storage::disk('local')->delete($report->file_path);
            }

            $report->delete();
            $deleted++;
        }

        $this->info($dryRun ? "Dry run complete: {$deleted} report(s) eligible." : "Deleted {$deleted} expired report(s).");
        return self::SUCCESS;
    }
}
