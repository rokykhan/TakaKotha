<?php

namespace App\Jobs;

use App\Contracts\SmsProviderInterface;
use App\Models\SmsLog;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use RuntimeException;
use Throwable;

class SendDueSmsReminderJob implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    /** @var array<int, int> */
    public array $backoff = [10, 60, 180];

    public function __construct(public readonly int $smsLogId)
    {
    }

    public function handle(SmsProviderInterface $sms): void
    {
        $log = SmsLog::find($this->smsLogId);
        if (! $log) {
            return;
        }

        if (in_array($log->status, ['sent', 'logged'], true)) {
            return;
        }

        $res = $sms->send($log->to_phone, $log->body);

        if (! ($res['ok'] ?? false)) {
            $log->update(['provider' => $sms->name()]);
            throw new RuntimeException("SMS delivery failed via provider '{$sms->name()}' for SmsLog #{$log->id}");
        }

        $log->update([
            'provider' => $sms->name(),
            'status' => $res['status'],
        ]);
    }

    public function failed(?Throwable $exception): void
    {
        $log = SmsLog::find($this->smsLogId);
        if ($log && ! in_array($log->status, ['sent', 'logged'], true)) {
            $log->update(['status' => 'failed']);
        }
    }
}
