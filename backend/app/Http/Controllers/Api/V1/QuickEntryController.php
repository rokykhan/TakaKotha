<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\Transaction;
use Illuminate\Http\JsonResponse;

/** The expenses entered most often, so they can be added again with one tap. */
class QuickEntryController extends Controller
{
    public function index(Account $account): JsonResponse
    {
        $entries = Transaction::where('account_id', $account->id)
            ->where('type', 'expense')
            ->where('currency', $account->base_currency)
            ->where('occurred_at', '>=', now('Asia/Dhaka')->subDays(90)->toDateString())
            // An archived wallet should not receive new entries.
            ->where(fn ($q) => $q->whereNull('wallet_id')->orWhereHas('wallet', fn ($w) => $w->where('is_archived', false)))
            ->select('amount', 'category_id', 'wallet_id', 'description')
            ->selectRaw('COUNT(*) as times, MAX(occurred_at) as last_used')
            ->groupBy('amount', 'category_id', 'wallet_id', 'description')
            ->havingRaw('COUNT(*) >= 2')
            ->orderByDesc('times')
            ->orderByDesc('last_used')
            ->limit(6)
            ->with(['category', 'wallet'])
            ->get()
            ->map(fn (Transaction $t) => [
                'amount' => $t->amount,
                'category_id' => $t->category_id,
                'category_name' => $t->category?->name,
                'wallet_id' => $t->wallet_id,
                'wallet_name' => $t->wallet?->name,
                'description' => $t->description,
                'times' => (int) $t->times,
            ]);

        return response()->json(['data' => $entries]);
    }
}
