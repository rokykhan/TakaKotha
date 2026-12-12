<?php

namespace App\Domain;

use App\Models\Account;

class TransferService
{
    public function __construct(private readonly LedgerService $ledger)
    {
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
        return $this->ledger->transfer(
            $account,
            $fromWalletId,
            $toWalletId,
            $amount,
            $note,
            $occurredAt,
            $exchangeRate
        );
    }
}
