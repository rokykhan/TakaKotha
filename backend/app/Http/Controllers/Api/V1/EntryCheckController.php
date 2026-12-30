<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\Transaction;
use Illuminate\Http\JsonResponse;

/** Points out entries that look like mistakes. It only reports; nothing is changed. */
class EntryCheckController extends Controller
{
    /** An expense is "unusual" when it is this many times the usual one in its category. */
    private const LARGE_FACTOR = 5;

    private const MIN_HISTORY = 5;

    public function index(Account $account): JsonResponse
    {
        $today = now('Asia/Dhaka');
        $recentFrom = $today->copy()->subDays(30)->toDateString();

        $all = Transaction::where('account_id', $account->id)
            ->where('occurred_at', '>=', $today->copy()->subDays(180)->toDateString())
            ->with(['category', 'wallet'])
            ->orderByDesc('occurred_at')
            ->orderByDesc('id')
            ->get();
        $recent = $all->filter(fn ($t) => $t->occurred_at->toDateString() >= $recentFrom);

        $duplicates = $recent
            ->groupBy(fn ($t) => json_encode([
                $t->type, (string) $t->amount, $t->currency, $t->occurred_at->toDateString(),
                $t->category_id, $t->wallet_id, $t->description,
            ]))
            ->filter(fn ($group) => $group->count() > 1)
            ->map(fn ($group) => $group->map(fn ($t) => $this->row($t))->values())
            ->values();

        $byCategory = $all->where('type', 'expense')->whereNotNull('category_id')->groupBy('category_id');
        $large = $recent->where('type', 'expense')->whereNotNull('category_id')
            ->map(function ($t) use ($byCategory) {
                // Compare with the other entries, so a huge one cannot raise its own bar.
                $others = $byCategory[$t->category_id]->where('id', '!=', $t->id);
                if ($others->count() < self::MIN_HISTORY) {
                    return null;
                }
                $usual = (float) $others->median(fn ($o) => (float) $o->base_amount);

                return $usual > 0 && (float) $t->base_amount > $usual * self::LARGE_FACTOR
                    ? $this->row($t) + ['usual' => number_format($usual, 2, '.', '')]
                    : null;
            })
            ->filter()
            ->values();

        return response()->json(['duplicates' => $duplicates, 'large' => $large]);
    }

    private function row(Transaction $t): array
    {
        return [
            'id' => $t->id,
            'type' => $t->type,
            'amount' => $t->amount,
            'currency' => $t->currency,
            'base_amount' => $t->base_amount,
            'occurred_at' => $t->occurred_at->toDateString(),
            'description' => $t->description,
            'category_name' => $t->category?->name,
            'wallet_name' => $t->wallet?->name,
        ];
    }
}
