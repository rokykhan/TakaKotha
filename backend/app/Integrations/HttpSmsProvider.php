<?php

namespace App\Integrations;

use App\Contracts\SmsProviderInterface;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

class HttpSmsProvider implements SmsProviderInterface
{
    public function __construct(
        private readonly ?string $url,
        private readonly ?string $apiKey,
        private readonly string $senderId = 'TakaKotha',
        private readonly string $method = 'POST',
        private readonly string $apiKeyHeader = 'Authorization',
        private readonly int $timeout = 15,
    ) {
    }

    public function name(): string
    {
        return 'http';
    }

    public function send(string $toPhone, string $message): array
    {
        if (empty($this->url) || empty($this->apiKey)) {
            Log::warning('[SMS:HTTP] Provider not configured; missing SMS_HTTP_URL or SMS_HTTP_API_KEY.');
            return [
                'ok' => false,
                'status' => 'failed',
                'reference' => null,
            ];
        }

        try {
            $request = Http::timeout($this->timeout)
                ->withHeaders([
                    $this->apiKeyHeader => $this->apiKeyHeader === 'Authorization'
                        ? (str_starts_with($this->apiKey, 'Bearer ') ? $this->apiKey : "Bearer {$this->apiKey}")
                        : $this->apiKey,
                ]);

            $payload = [
                'to' => $toPhone,
                'sender_id' => $this->senderId,
                'message' => $message,
            ];

            $response = strtoupper($this->method) === 'GET'
                ? $request->get($this->url, $payload)
                : $request->post($this->url, $payload);

            if (! $response->successful()) {
                Log::warning('[SMS:HTTP] Non-2xx response from SMS gateway', [
                    'status' => $response->status(),
                    'to' => $toPhone,
                ]);

                return [
                    'ok' => false,
                    'status' => 'failed',
                    'reference' => null,
                ];
            }

            $reference = $response->json('reference')
                ?? $response->json('id')
                ?? $response->json('message_id');

            return [
                'ok' => true,
                'status' => 'sent',
                'reference' => $reference !== null ? (string) $reference : null,
            ];
        } catch (Throwable $e) {
            Log::error('[SMS:HTTP] Exception sending SMS', [
                'to' => $toPhone,
                'error' => $e->getMessage(),
            ]);

            return [
                'ok' => false,
                'status' => 'failed',
                'reference' => null,
            ];
        }
    }
}
