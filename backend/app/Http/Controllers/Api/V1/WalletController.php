<?php

namespace App\Http\Controllers\Api\V1;

use App\Domain\IdempotencyService;
use App\Domain\LedgerService;
use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\Wallet;
use App\Models\WalletTransaction;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class WalletController extends Controller
{
    public function index(Request $request, Account $account, LedgerService $ledger): JsonResponse
    {
        $includeArchived = filter_var($request->query('include_archived', false), FILTER_VALIDATE_BOOLEAN);
        $totals = $ledger->walletTotals($account, $includeArchived);

        return response()->json([
            'data' => $totals['wallets'],
            'total_balance' => $totals['total_balance'],
            'totals_by_currency' => $totals['totals_by_currency'],
            'mixed_currencies' => $totals['mixed_currencies'],
        ]);
    }

    public function store(Request $request, Account $account): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'type' => ['required', 'in:cash,bank,mfs,card,other'],
            'currency' => ['nullable', 'string', 'max:10'],
            'opening_balance' => ['nullable', 'numeric'],
            'color' => ['nullable', 'string', 'max:20'],
        ]);

        $opening = number_format((float) ($data['opening_balance'] ?? 0), 4, '.', '');

        $wallet = Wallet::create([
            'account_id' => $account->id,
            'name' => $data['name'],
            'type' => $data['type'],
            'currency' => strtoupper($data['currency'] ?? $account->base_currency),
            'opening_balance' => $opening,
            'current_balance' => $opening,
            'color' => $data['color'] ?? null,
        ]);

        return response()->json(['data' => $wallet], 201);
    }

    public function destroy(Account $account, Wallet $wallet, LedgerService $ledger): JsonResponse
    {
        if ($wallet->account_id !== $account->id) {
            return response()->json(['message' => 'পাওয়া যায়নি।'], 404);
        }

        $ledger->deleteWallet($account, $wallet);

        return response()->json(null, 204);
    }

    public function archive(Request $request, Account $account, Wallet $wallet, LedgerService $ledger): JsonResponse
    {
        if ($wallet->account_id !== $account->id) {
            return response()->json(['message' => 'পাওয়া যায়নি।'], 404);
        }

        $data = $request->validate([
            'is_archived' => ['sometimes', 'boolean'],
        ]);

        $next = array_key_exists('is_archived', $data)
            ? (bool) $data['is_archived']
            : ! (bool) $wallet->is_archived;

        $updated = $ledger->setWalletArchived($account, $wallet, $next);

        return response()->json(['data' => $updated]);
    }

    public function transfer(
        Request $request,
        Account $account,
        LedgerService $ledger,
        IdempotencyService $idempotency
    ): JsonResponse {
        $data = $request->validate([
            'from_wallet_id' => ['required', 'integer'],
            'to_wallet_id' => ['required', 'integer'],
            'amount' => ['required', 'numeric', 'gt:0'],
            'exchange_rate' => ['nullable', 'numeric', 'gt:0'],
            'note' => ['nullable', 'string', 'max:255'],
            'occurred_at' => ['nullable', 'date'],
        ]);

        return $idempotency->run(
            $request,
            "accounts/{$account->id}/wallets/transfer",
            function () use ($ledger, $account, $data) {
                $result = $ledger->transfer(
                    $account,
                    (int) $data['from_wallet_id'],
                    (int) $data['to_wallet_id'],
                    number_format((float) $data['amount'], 4, '.', ''),
                    $data['note'] ?? null,
                    $data['occurred_at'] ?? null,
                    isset($data['exchange_rate']) ? (string) $data['exchange_rate'] : null
                );

                return [
                    'body' => [
                        'message' => 'ট্রান্সফার সম্পন্ন হয়েছে।',
                        'transfer_group_id' => $result['transfer_group_id'],
                        'exchange_rate' => $result['exchange_rate'],
                        'debit_amount' => $result['debit_amount'],
                        'credit_amount' => $result['credit_amount'],
                    ],
                    'status' => 201,
                ];
            }
        );
    }

    public function history(Request $request, Account $account): JsonResponse
    {
        $perPage = min(100, max(1, (int) $request->query('per_page', 50)));
        $paginated = WalletTransaction::where('account_id', $account->id)
            ->with('wallet:id,name')
            ->orderByDesc('occurred_at')
            ->orderByDesc('id')
            ->paginate($perPage);

        $rows = collect($paginated->items())
            ->map(fn ($r) => [
                'id' => $r->id,
                'wallet_id' => $r->wallet_id,
                'wallet_name' => $r->wallet?->name,
                'direction' => $r->direction,
                'amount' => (string) $r->amount,
                'currency' => $r->currency,
                'source_type' => $r->source_type,
                'source_id' => $r->source_id,
                'transfer_group_id' => $r->transfer_group_id,
                'note' => $r->note,
                'occurred_at' => $r->occurred_at?->toISOString(),
            ]);

        return response()->json([
            'data' => $rows,
            'meta' => [
                'current_page' => $paginated->currentPage(),
                'last_page' => $paginated->lastPage(),
                'per_page' => $paginated->perPage(),
                'total' => $paginated->total(),
            ],
        ]);
    }
}
