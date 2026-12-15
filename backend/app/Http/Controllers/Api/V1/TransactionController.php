<?php

namespace App\Http\Controllers\Api\V1;

use App\Domain\CarryoverService;
use App\Domain\IdempotencyService;
use App\Domain\LedgerService;
use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\Category;
use App\Models\Transaction;
use App\Models\WalletTransaction;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

class TransactionController extends Controller
{
    public function dashboard(Request $request, Account $account, CarryoverService $carryover): JsonResponse
    {
        $tz = $request->user()?->preferences?->timezone ?: (string) config('app.display_timezone', 'Asia/Dhaka');
        $scope = (string) $request->query('scope', 'month');
        if (! in_array($scope, ['today', 'month', 'all'], true)) {
            $scope = 'month';
        }

        $month = $request->query('month', now($tz)->format('Y-m'));
        $today = now($tz)->toDateString();
        $start = $scope === 'today'
            ? $today
            : Carbon::createFromFormat('Y-m', $month)->startOfMonth()->toDateString();
        $end = $scope === 'today'
            ? $today
            : Carbon::createFromFormat('Y-m', $month)->endOfMonth()->toDateString();

        $settings = $account->settings;
        $mode = $settings?->carryover_mode ?? 'net_balance';
        $openingBalance = $scope === 'month'
            ? $carryover->openingBalanceForMonth($account, $month, $mode)
            : '0.0000';

        $incomeQuery = Transaction::where('account_id', $account->id)->where('type', 'income');
        $expenseQuery = Transaction::where('account_id', $account->id)->where('type', 'expense');
        if ($scope !== 'all') {
            $incomeQuery->whereBetween('occurred_at', [$start, $end]);
            $expenseQuery->whereBetween('occurred_at', [$start, $end]);
        }

        $periodIncome = (string) ($incomeQuery->sum('base_amount') ?? '0');
        $periodExpense = (string) ($expenseQuery->sum('base_amount') ?? '0');

        $netBalance = bcsub($periodIncome, $periodExpense, 4);

        $periodWalletIn = '0.0000';
        $periodWalletOut = '0.0000';
        if ($mode === 'wallet_balances' && $scope === 'month') {
            $baseCurrency = strtoupper((string) $account->base_currency);
            $periodWalletIn = (string) (WalletTransaction::where('account_id', $account->id)
                ->where('currency', $baseCurrency)
                ->where('direction', 'in')
                ->whereDate('occurred_at', '>=', $start)
                ->whereDate('occurred_at', '<=', $end)
                ->sum('amount') ?? '0');
            $periodWalletOut = (string) (WalletTransaction::where('account_id', $account->id)
                ->where('currency', $baseCurrency)
                ->where('direction', 'out')
                ->whereDate('occurred_at', '>=', $start)
                ->whereDate('occurred_at', '<=', $end)
                ->sum('amount') ?? '0');
            // In wallet_balances mode, closing_balance MUST match next month's opening_balance
            // (including due settlements, savings transfers, and wallet-linked transactions).
            $closingBalance = bcsub(bcadd($openingBalance, $periodWalletIn, 4), $periodWalletOut, 4);
        } else {
            $closingBalance = bcadd($openingBalance, $netBalance, 4);
        }

        $walletNet = bcsub($periodWalletIn, $periodWalletOut, 4);
        $periodAdjustments = ($mode === 'wallet_balances' && $scope === 'month')
            ? bcsub($walletNet, $netBalance, 4)
            : '0.0000';

        $query = Transaction::where('account_id', $account->id)
            ->with(['category', 'wallet']);

        if ($scope !== 'all') {
            $query->whereBetween('occurred_at', [$start, $end]);
        }

        if ($type = $request->query('type')) {
            $query->where('type', $type);
        }
        if ($categoryId = $request->query('category_id')) {
            $query->where('category_id', $categoryId);
        }
        if ($walletId = $request->query('wallet_id')) {
            $query->where('wallet_id', $walletId);
        }
        if ($q = trim((string) $request->query('q', ''))) {
            $query->where('description', 'like', "%{$q}%");
        }

        $paginated = $query->orderByDesc('occurred_at')->orderByDesc('id')->paginate(50);

        return response()->json([
            'month' => $month,
            'carryover_mode' => $mode,
            'opening_balance' => $openingBalance,
            'total_income' => $periodIncome,
            'total_expense' => $periodExpense,
            'net_balance' => $netBalance,
            'closing_balance' => $closingBalance,
            'period_wallet_in' => $periodWalletIn,
            'period_wallet_out' => $periodWalletOut,
            'period_adjustments' => $periodAdjustments,
            'transaction_count' => $paginated->total(),
            'category_breakdown' => [],
            'transactions' => [
                'data' => $paginated->items(),
                'current_page' => $paginated->currentPage(),
                'last_page' => $paginated->lastPage(),
                'total' => $paginated->total(),
            ],
        ]);
    }

    public function store(
        Request $request,
        Account $account,
        LedgerService $ledger,
        IdempotencyService $idempotency
    ): JsonResponse {
        $data = $request->validate([
            'type' => ['required', 'in:income,expense'],
            'amount' => ['required', 'numeric', 'gt:0'],
            'currency' => ['nullable', 'string', 'max:10'],
            'exchange_rate' => ['nullable', 'numeric', 'gt:0'],
            'category_id' => ['nullable', 'integer'],
            'wallet_id' => ['nullable', 'integer'],
            'description' => ['nullable', 'string', 'max:500'],
            'occurred_at' => ['required', 'date'],
            'receipt' => ['nullable', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:4096'],
        ]);

        $receiptPath = null;
        if ($request->hasFile('receipt')) {
            $ext = $request->file('receipt')->guessExtension() ?: 'jpg';
            $receiptPath = $request->file('receipt')->storeAs(
                "receipts/{$account->id}",
                'rcpt-' . Str::uuid() . ".{$ext}",
                'local'
            );
            $data['receipt_path'] = $receiptPath;
        }

        try {
            return $idempotency->run(
                $request,
                "accounts/{$account->id}/transactions",
                function () use ($ledger, $account, $request, $data) {
                    $tx = $ledger->createTransaction($account, $request->user(), $data);
                    return [
                        'body' => ['data' => $tx->load(['category', 'wallet'])],
                        'status' => 201,
                    ];
                }
            );
        } catch (\Throwable $e) {
            if ($receiptPath && Storage::disk('local')->exists($receiptPath)) {
                Storage::disk('local')->delete($receiptPath);
            }
            throw $e;
        }
    }

    public function update(
        Request $request,
        Account $account,
        Transaction $transaction,
        LedgerService $ledger,
        IdempotencyService $idempotency
    ): JsonResponse {
        if ($transaction->account_id !== $account->id) {
            return response()->json(['message' => 'পাওয়া যায়নি।'], 404);
        }

        $data = $request->validate([
            'type' => ['required', 'in:income,expense'],
            'amount' => ['required', 'numeric', 'gt:0'],
            'currency' => ['nullable', 'string', 'max:10'],
            'exchange_rate' => ['nullable', 'numeric', 'gt:0'],
            'category_id' => ['nullable', 'integer'],
            'wallet_id' => ['nullable', 'integer'],
            'description' => ['nullable', 'string', 'max:500'],
            'occurred_at' => ['required', 'date'],
            'receipt' => ['nullable', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:4096'],
            'remove_receipt' => ['nullable', 'boolean'],
        ]);

        $newReceiptPath = null;
        $oldReceiptPath = $transaction->receipt_path;

        if ($request->hasFile('receipt')) {
            $ext = $request->file('receipt')->guessExtension() ?: 'jpg';
            $newReceiptPath = $request->file('receipt')->storeAs(
                "receipts/{$account->id}",
                'rcpt-' . Str::uuid() . ".{$ext}",
                'local'
            );
            $data['receipt_path'] = $newReceiptPath;
        } elseif (! empty($data['remove_receipt'])) {
            $data['receipt_path'] = null;
        }

        try {
            $response = $idempotency->run(
                $request,
                "accounts/{$account->id}/transactions/{$transaction->id}:update",
                function () use ($ledger, $account, $transaction, $data) {
                    $updated = $ledger->updateTransaction($account, $transaction, $data);
                    return [
                        'body' => ['data' => $updated],
                        'status' => 200,
                    ];
                }
            );

            if (($newReceiptPath !== null || ! empty($data['remove_receipt'])) && $oldReceiptPath && Storage::disk('local')->exists($oldReceiptPath)) {
                Storage::disk('local')->delete($oldReceiptPath);
            }

            return $response;
        } catch (\Throwable $e) {
            if ($newReceiptPath && Storage::disk('local')->exists($newReceiptPath)) {
                Storage::disk('local')->delete($newReceiptPath);
            }
            throw $e;
        }
    }

    public function destroy(
        Request $request,
        Account $account,
        Transaction $transaction,
        LedgerService $ledger,
        IdempotencyService $idempotency
    ): JsonResponse {
        if ($transaction->account_id !== $account->id) {
            return response()->json(['message' => 'পাওয়া যায়নি।'], 404);
        }

        return $idempotency->run(
            $request,
            "accounts/{$account->id}/transactions/{$transaction->id}:delete",
            function () use ($ledger, $account, $transaction) {
                $ledger->deleteTransaction($account, $transaction);
                return [
                    'body' => null,
                    'status' => 204,
                ];
            }
        );
    }

    public function receipt(Account $account, Transaction $transaction): Response
    {
        if ($transaction->account_id !== $account->id || ! $transaction->receipt_path) {
            return response()->json(['message' => 'রসিদ পাওয়া যায়নি।'], 404);
        }

        if (! Storage::disk('local')->exists($transaction->receipt_path)) {
            return response()->json(['message' => 'রসিদের ফাইল পাওয়া যায়নি।'], 404);
        }

        $mime = Storage::disk('local')->mimeType($transaction->receipt_path) ?: 'application/octet-stream';
        $content = Storage::disk('local')->get($transaction->receipt_path);

        return response($content, 200, [
            'Content-Type' => $mime,
            'Content-Disposition' => 'inline; filename="receipt-' . $transaction->id . '"',
            'Cache-Control' => 'private, max-age=3600',
        ]);
    }

    public function categories(Account $account): JsonResponse
    {
        $cats = Category::where('account_id', $account->id)
            ->orderBy('type')
            ->orderByRaw('CASE WHEN parent_id IS NULL THEN 0 ELSE 1 END')
            ->orderBy('id')
            ->get();

        return response()->json(['data' => $cats]);
    }

    public function suggestCategory(Request $request, Account $account): JsonResponse
    {
        $q = trim((string) $request->query('q', ''));
        $type = $request->query('type', 'expense');

        if (mb_strlen($q) < 2) {
            return response()->json(['category' => null]);
        }

        $match = Transaction::where('account_id', $account->id)
            ->where('type', $type)
            ->whereNotNull('category_id')
            ->where('description', 'like', "%{$q}%")
            ->latest('id')
            ->first();

        $category = $match
            ? Category::where('account_id', $account->id)->find($match->category_id)
            : null;

        return response()->json(['category' => $category]);
    }

    public function storeCategory(Request $request, Account $account): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'name_bn' => ['nullable', 'string', 'max:120'],
            'type' => ['required', 'in:income,expense,both'],
            'parent_id' => ['nullable', 'integer'],
            'color' => ['nullable', 'string', 'max:20'],
            'icon' => ['nullable', 'string', 'max:40'],
        ]);

        $parentId = $this->validateParentCategory($account, $data['parent_id'] ?? null, $data['type']);

        $category = Category::create([
            'account_id' => $account->id,
            'parent_id' => $parentId,
            'name' => $data['name'],
            'name_bn' => $data['name_bn'] ?? null,
            'type' => $data['type'],
            'color' => $data['color'] ?? ($data['type'] === 'income' ? '#10b981' : '#f43f5e'),
            'icon' => $data['icon'] ?? null,
            'is_default' => false,
        ]);

        return response()->json(['data' => $category], 201);
    }

    public function updateCategory(Request $request, Account $account, Category $category): JsonResponse
    {
        if ($category->account_id !== $account->id) {
            return response()->json(['message' => 'পাওয়া যায়নি।'], 404);
        }

        $data = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'name_bn' => ['nullable', 'string', 'max:120'],
            'type' => ['required', 'in:income,expense,both'],
            'parent_id' => ['nullable', 'integer'],
            'color' => ['nullable', 'string', 'max:20'],
            'icon' => ['nullable', 'string', 'max:40'],
        ]);

        $parentId = $this->validateParentCategory($account, $data['parent_id'] ?? null, $data['type'], $category->id);

        $category->fill([
            'parent_id' => $parentId,
            'name' => $data['name'],
            'name_bn' => $data['name_bn'] ?? null,
            'type' => $data['type'],
            'color' => $data['color'] ?? $category->color,
            'icon' => $data['icon'] ?? $category->icon,
        ])->save();

        return response()->json(['data' => $category]);
    }

    private function validateParentCategory(Account $account, ?int $parentId, string $type, ?int $selfId = null): ?int
    {
        if (! $parentId) {
            return null;
        }
        if ($selfId !== null && $parentId === $selfId) {
            throw ValidationException::withMessages([
                'parent_id' => ['একটি ক্যাটাগরি নিজের সাব-ক্যাটাগরি হতে পারে না।'],
            ]);
        }

        $parent = Category::where('account_id', $account->id)->findOrFail($parentId);
        if ($parent->type !== $type && $parent->type !== 'both' && $type !== 'both') {
            throw ValidationException::withMessages([
                'parent_id' => ['মূল ক্যাটাগরি ও সাব-ক্যাটাগরির ধরন একই হতে হবে।'],
            ]);
        }
        if ($parent->parent_id !== null) {
            throw ValidationException::withMessages([
                'parent_id' => ['শুধুমাত্র এক স্তরের সাব-ক্যাটাগরি সমর্থিত।'],
            ]);
        }

        return $parent->id;
    }

    public function destroyCategory(Account $account, Category $category): JsonResponse
    {
        if ($category->account_id !== $account->id) {
            return response()->json(['message' => 'পাওয়া যায়নি।'], 404);
        }

        $category->delete();

        return response()->json(null, 204);
    }

    public function trash(Request $request, Account $account): JsonResponse
    {
        $perPage = min(100, max(1, (int) $request->query('per_page', 30)));
        $paginated = Transaction::onlyTrashed()
            ->where('account_id', $account->id)
            ->with(['category', 'wallet'])
            ->orderByDesc('deleted_at')
            ->paginate($perPage);

        return response()->json([
            'data' => $paginated->items(),
            'meta' => [
                'current_page' => $paginated->currentPage(),
                'last_page' => $paginated->lastPage(),
                'per_page' => $paginated->perPage(),
                'total' => $paginated->total(),
            ],
        ]);
    }

    public function restore(Account $account, int $transactionId, LedgerService $ledger): JsonResponse
    {
        $tx = $ledger->restoreTransaction($account, $transactionId);

        return response()->json(['data' => $tx, 'message' => 'লেনদেন পুনরুদ্ধার করা হয়েছে।']);
    }

    public function forceDestroy(Account $account, int $transactionId, LedgerService $ledger): JsonResponse
    {
        $ledger->forceDeleteTransaction($account, $transactionId);

        return response()->json(null, 204);
    }

    public function bulkDestroy(Request $request, Account $account, LedgerService $ledger): JsonResponse
    {
        $data = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:200'],
            'ids.*' => ['integer'],
        ]);

        $deleted = $ledger->bulkDeleteTransactions($account, $data['ids']);

        return response()->json([
            'deleted_count' => $deleted,
            'message' => "{$deleted}টি লেনদেন ট্র্যাশে পাঠানো হয়েছে।",
        ]);
    }

    public function analytics(Request $request, Account $account): JsonResponse
    {
        $tz = $request->user()?->preferences?->timezone ?: (string) config('app.display_timezone', 'Asia/Dhaka');
        $month = $request->query('month', now($tz)->format('Y-m'));
        $start = Carbon::createFromFormat('Y-m', $month)->startOfMonth()->toDateString();
        $end = Carbon::createFromFormat('Y-m', $month)->endOfMonth()->toDateString();

        $rows = Transaction::where('account_id', $account->id)
            ->with('category')
            ->whereBetween('occurred_at', [$start, $end])
            ->orderBy('occurred_at')
            ->get();

        $totalIncome = '0.0000';
        $totalExpense = '0.0000';
        $catBuckets = [];
        $daily = [];

        foreach ($rows as $tx) {
            $amt = (string) $tx->base_amount;
            $dateKey = $tx->occurred_at->toDateString();

            if (! isset($daily[$dateKey])) {
                $daily[$dateKey] = [
                    'date' => $dateKey,
                    'income' => '0.0000',
                    'expense' => '0.0000',
                    'net' => '0.0000',
                    'count' => 0,
                ];
            }

            if ($tx->type === 'income') {
                $totalIncome = bcadd($totalIncome, $amt, 4);
                $daily[$dateKey]['income'] = bcadd($daily[$dateKey]['income'], $amt, 4);
            } else {
                $totalExpense = bcadd($totalExpense, $amt, 4);
                $daily[$dateKey]['expense'] = bcadd($daily[$dateKey]['expense'], $amt, 4);
            }
            $daily[$dateKey]['net'] = bcsub($daily[$dateKey]['income'], $daily[$dateKey]['expense'], 4);
            $daily[$dateKey]['count']++;

            $catId = $tx->category_id ?? 0;
            $catKey = "{$tx->type}|{$catId}";
            if (! isset($catBuckets[$catKey])) {
                $catBuckets[$catKey] = [
                    'category_id' => $tx->category_id,
                    'category_name' => $tx->category?->name_bn ?: ($tx->category?->name ?: ($tx->type === 'income' ? 'অন্যান্য আয়' : 'অন্যান্য ব্যয়')),
                    'type' => $tx->type,
                    'color' => $tx->category?->color ?: ($tx->type === 'income' ? '#10b981' : '#f43f5e'),
                    'total' => '0.0000',
                    'count' => 0,
                ];
            }
            $catBuckets[$catKey]['total'] = bcadd($catBuckets[$catKey]['total'], $amt, 4);
            $catBuckets[$catKey]['count']++;
        }

        usort($catBuckets, fn ($a, $b) => bccomp($b['total'], $a['total'], 4));

        return response()->json([
            'month' => $month,
            'total_income' => $totalIncome,
            'total_expense' => $totalExpense,
            'net_balance' => bcsub($totalIncome, $totalExpense, 4),
            'category_breakdown' => array_values($catBuckets),
            'daily_totals' => array_values($daily),
        ]);
    }
}
