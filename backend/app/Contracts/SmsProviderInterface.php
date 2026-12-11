<?php

namespace App\Contracts;

interface SmsProviderInterface
{
    public function name(): string;

    /**
     * @return array{ok: bool, status: string, reference: ?string}
     */
    public function send(string $toPhone, string $message): array;
}
