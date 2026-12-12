<?php

namespace App\Domain;

use App\Models\IdempotencyKey;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class IdempotencyService
{
    /**
     * Execute a money-mutating action safely with database-backed idempotency.
     *
     * Concurrent requests sharing the same (user_id, endpoint, key) serialize on
     * PostgreSQL's unique index insert + row lock, so the mutation runs once and
     * duplicates replay the original response.
     *
     * @param  callable(): array{body: mixed, status: int}  $callback
     */
    public function run(Request $request, string $endpoint, callable $callback): JsonResponse
    {
        $rawKey = $request->header('Idempotency-Key');
        $key = is_string($rawKey) ? trim($rawKey) : '';

        if ($key === '') {
            $result = DB::transaction($callback);
            return $this->toResponse($result['body'], $result['status']);
        }

        $key = mb_substr($key, 0, 120);
        $userId = $request->user()->id;

        return DB::transaction(function () use ($userId, $endpoint, $key, $callback) {
            $now = now();

            DB::table('idempotency_keys')->insertOrIgnore([
                'user_id' => $userId,
                'endpoint' => $endpoint,
                'key' => $key,
                'response_body' => null,
                'status_code' => 0,
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            $record = IdempotencyKey::query()
                ->where('user_id', $userId)
                ->where('endpoint', $endpoint)
                ->where('key', $key)
                ->lockForUpdate()
                ->firstOrFail();

            if ($record->status_code > 0) {
                return $this->toResponse($record->response_body, $record->status_code);
            }

            $result = $callback();

            $record->response_body = $result['body'];
            $record->status_code = $result['status'];
            $record->save();

            return $this->toResponse($result['body'], $result['status']);
        });
    }

    private function toResponse(mixed $body, int $status): JsonResponse
    {
        if ($status === 204) {
            return response()->json(null, 204);
        }

        return response()->json($body, $status);
    }
}
