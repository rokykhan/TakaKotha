<?php

namespace App\Http\Controllers\Api\V1;

use App\Domain\LedgerService;
use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\Category;
use App\Models\RecurringTransaction;
use App\Models\User;
use App\Models\Wallet;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class RecurringTransactionController extends Controller
{
    public function index(Account $account): JsonResponse
    {
        $rows = RecurringTransaction::where('account_id', $account->id)
            ->with(['category', 'wallet'])
            ->orderByDesc('is_active')
            ->orderBy('next_run_date')
            ->get();

        return response()->json(['data' => $rows]);
    }

    public function store(Request $request, Account $account): JsonResponse
    {
        $data = $this->validatedPayload($request, $account);

        $rule = RecurringTransaction::create([
            ...$data,
            'account_id' => $account->id,
            'created_by' => $request->user()->id,
        ]);

        return response()->json(['data' => $rule->load(['category', 'wallet'])], 201);
    }

    public function update(Request $request, Account $account, RecurringTransaction $recurring): JsonResponse
    {
        if ($recurring->account_id !== $account->id) {
            return response()->json(['message' => 'পাওয়া যায়নি।'], 404);
        }

        $data = $this->validatedPayload($request, $account);
        $recurring->fill($data)->save();

        return response()->json(['data' => $recurring->fresh(['category', 'wallet'])]);
    }

    public function toggle(Account $account, RecurringTransaction $recurring): JsonResponse
    {
        if ($recurring->account_id !== $account->id) {
            return response()->json(['message' => 'পাওয়া যায়নি।'], 404);
        }

        $recurring->is_active = ! $recurring->is_active;
        $recurring->save();

        return response()->json(['data' => $recurring->fresh(['category', 'wallet'])]);
    }

    public function destroy(Account $account, RecurringTransaction $recurring): JsonResponse
    {
        if ($recurring->account_id !== $account->id) {
            return response()->json(['message' => 'পাওয়া যায়নি।'], 404);
        }

        $recurring->delete();

        return response()->json(null, 204);
    }

    public function runNow(
        Request $request,
        Account $account,
        RecurringTransaction $recurring,
        LedgerService $ledger
    ): JsonResponse {
        if ($recurring->account_id !== $account->id) {
            return response()->json(['message' => 'পাওয়া যায়নি।'], 404);
        }

        $tz = $request->user()?->preferences?->timezone ?: (string) config('app.display_timezone', 'Asia/Dhaka');
        $today = now($tz)->toDateString();

        $tx = DB::transaction(function () use ($account, $recurring, $ledger, $request, $today) {
            $locked = RecurringTransaction::where('account_id', $account->id)
                ->where('id', $recurring->id)
                ->lockForUpdate()
                ->firstOrFail();

            $created = $ledger->createTransaction($account, $request->user(), [
                'type' => $locked->type,
                'amount' => (string) $locked->amount,
                'currency' => $locked->currency,
                'exchange_rate' => (string) $locked->exchange_rate,
                'category_id' => $locked->category_id,
                'wallet_id' => $locked->wallet_id,
                'description' => $locked->description,
                'occurred_at' => $today,
            ]);

            $locked->last_run_at = now();
            $locked->next_run_date = $locked->advanceNextRunDate();
            if ($locked->end_date && $locked->next_run_date->gt($locked->end_date)) {
                $locked->is_active = false;
            }
            $locked->save();

            return $created;
        });

        return response()->json([
            'transaction' => $tx->load(['category', 'wallet']),
            'recurring' => $recurring->fresh(['category', 'wallet']),
        ], 201);
    }

    /**
     * @return array<string, mixed>
     */
    private function validatedPayload(Request $request, Account $account): array
    {
        $data = $request->validate([
            'type' => ['required', 'in:income,expense'],
            'amount' => ['required', 'numeric', 'gt:0'],
            'currency' => ['nullable', 'string', 'max:10'],
            'exchange_rate' => ['nullable', 'numeric', 'gt:0'],
            'category_id' => ['nullable', 'integer'],
            'wallet_id' => ['nullable', 'integer'],
            'description' => ['nullable', 'string', 'max:500'],
            'frequency' => ['required', 'in:daily,weekly,monthly,yearly'],
            'run_time' => ['nullable', 'regex:/^\d{2}:\d{2}$/'],
            'day_of_week' => ['nullable', 'integer', 'min:0', 'max:6'],
            'day_of_month' => ['nullable', 'integer', 'min:1', 'max:31'],
            'next_run_date' => ['required', 'date'],
            'end_date' => ['nullable', 'date', 'after_or_equal:next_run_date'],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        if (! empty($data['category_id'])) {
            Category::where('account_id', $account->id)->findOrFail((int) $data['category_id']);
        }
        if (! empty($data['wallet_id'])) {
            Wallet::where('account_id', $account->id)->findOrFail((int) $data['wallet_id']);
        }

        $currency = strtoupper($data['currency'] ?? $account->base_currency);
        $baseCurrency = strtoupper((string) $account->base_currency);
        if ($currency !== $baseCurrency && (empty($data['exchange_rate']) || bccomp((string) $data['exchange_rate'], '0', 6) <= 0)) {
            throw ValidationException::withMessages([
                'exchange_rate' => ["ভিন্ন মুদ্রার ({$currency}) জন্য বিনিময় হার আবশ্যক।"],
            ]);
        }

        $data['currency'] = $currency;
        $data['exchange_rate'] = $currency === $baseCurrency ? 1 : $data['exchange_rate'];

        return $data;
    }
}
