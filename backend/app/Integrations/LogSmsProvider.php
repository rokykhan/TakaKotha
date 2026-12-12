<?php

namespace App\Integrations;

use App\Contracts\SmsProviderInterface;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

class LogSmsProvider implements SmsProviderInterface
{
    public function name(): string
    {
        return 'log';
    }

    public function send(string $toPhone, string $message): array
    {
        $ref = 'log-' . Str::uuid()->toString();
        Log::info('[SMS:LOG]', [
            'to' => $toPhone,
            'message' => $message,
            'reference' => $ref,
        ]);

        return [
            'ok' => true,
            'status' => 'logged',
            'reference' => $ref,
        ];
    }
}
