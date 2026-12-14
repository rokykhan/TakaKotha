<?php

namespace App\Http\Controllers\Api\V1;

use App\Domain\IdempotencyService;
use App\Domain\LedgerService;
use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\Budget;
use App\Models\Category;
use App\Models\Note;
use App\Models\SavingsGoal;
use App\Models\Task;
use App\Models\Transaction;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PlanningController extends Controller
{
    // --- BUDGETS ---
    public function budgets(Request $request, Account $account): JsonResponse
    {
        $month = $request->query('month', now()->format('Y-m'));
        $start = Carbon::createFromFormat('Y-m', $month)->startOfMonth()->toDateString();
        $end = Carbon::createFromFormat('Y-m', $month)->endOfMonth()->toDateString();

        $monthlyIncome = (string) (Transaction::where('account_id', $account->id)
            ->where('type', 'income')
            ->whereBetween('occurred_at', [$start, $end])
            ->sum('base_amount') ?? '0');

        // Include budgets created for this month plus latest recurring budgets from earlier months
        $exact = Budget::where('account_id', $account->id)
            ->where('year_month', $month)
            ->with('category')
            ->get()
            ->keyBy('category_id');

        $recurring = Budget::where('account_id', $account->id)
            ->where('is_recurring', true)
            ->where('year_month', '<', $month)
            ->with('category')
            ->orderByDesc('year_month')
            ->get();

        foreach ($recurring as $r) {
            if (! $exact->has($r->category_id)) {
                $exact->put($r->category_id, $r);
            }
        }

        $budgets = $exact->values()
            ->map(function (Budget $b) use ($account, $start, $end, $monthlyIncome, $month) {
                $spent = (string) (Transaction::where('account_id', $account->id)
                    ->where('type', 'expense')
                    ->where('category_id', $b->category_id)
                    ->whereBetween('occurred_at', [$start, $end])
                    ->sum('base_amount') ?? '0');

                $effectiveLimit = $b->limit_mode === 'percent' && $b->percent_of_income !== null
                    ? bcmul($monthlyIncome, bcdiv((string) $b->percent_of_income, '100', 6), 4)
                    : (string) $b->limit_amount;

                $remaining = bcsub($effectiveLimit, $spent, 4);
                $pct = (float) $effectiveLimit > 0 ? ((float) $spent / (float) $effectiveLimit) * 100 : 0;

                return [
                    'id' => $b->id,
                    'account_id' => $b->account_id,
                    'category_id' => $b->category_id,
                    'category' => $b->category,
                    'year_month' => $month,
                    'limit_mode' => $b->limit_mode ?? 'fixed',
                    'percent_of_income' => $b->percent_of_income !== null ? (string) $b->percent_of_income : null,
                    'limit_amount' => $effectiveLimit,
                    'spent_amount' => $spent,
                    'remaining_amount' => $remaining,
                    'percent_used' => round($pct, 2),
                    'is_over_budget' => bccomp($spent, $effectiveLimit, 4) > 0 && bccomp($effectiveLimit, '0', 4) > 0,
                    'currency' => $b->currency,
                    'alert_threshold_pct' => $b->alert_threshold_pct,
                    'is_recurring' => (bool) $b->is_recurring,
                    'color' => $b->color,
                ];
            });

        return response()->json(['data' => $budgets]);
    }

    public function storeBudget(Request $request, Account $account): JsonResponse
    {
        $data = $request->validate([
            'category_id' => ['required', 'integer'],
            'year_month' => ['required', 'regex:/^\d{4}-\d{2}$/'],
            'limit_mode' => ['sometimes', 'in:fixed,percent'],
            'limit_amount' => ['required_unless:limit_mode,percent', 'nullable', 'numeric', 'gt:0'],
            'percent_of_income' => ['required_if:limit_mode,percent', 'nullable', 'numeric', 'gt:0', 'max:100'],
            'alert_threshold_pct' => ['nullable', 'integer', 'min:10', 'max:100'],
            'is_recurring' => ['sometimes', 'boolean'],
            'color' => ['nullable', 'string', 'max:20'],
        ]);

        Category::where('account_id', $account->id)->findOrFail($data['category_id']);

        $mode = $data['limit_mode'] ?? 'fixed';
        $limitAmount = $mode === 'fixed'
            ? number_format((float) $data['limit_amount'], 4, '.', '')
            : '0.0000';

        $budget = Budget::updateOrCreate(
            [
                'account_id' => $account->id,
                'category_id' => $data['category_id'],
                'year_month' => $data['year_month'],
            ],
            [
                'limit_mode' => $mode,
                'percent_of_income' => $mode === 'percent' ? number_format((float) $data['percent_of_income'], 2, '.', '') : null,
                'limit_amount' => $limitAmount,
                'currency' => $account->base_currency,
                'alert_threshold_pct' => $data['alert_threshold_pct'] ?? 80,
                'is_recurring' => (bool) ($data['is_recurring'] ?? false),
                'color' => $data['color'] ?? '#2563eb',
            ]
        );

        return response()->json(['data' => $budget->load('category')], 201);
    }

    public function destroyBudget(Account $account, Budget $budget): JsonResponse
    {
        if ($budget->account_id !== $account->id) {
            return response()->json(['message' => 'পাওয়া যায়নি।'], 404);
        }
        $budget->delete();

        return response()->json(null, 204);
    }

    // --- SAVINGS ---
    public function savings(Request $request, Account $account): JsonResponse
    {
        $perPage = min(100, max(1, (int) $request->query('per_page', 30)));
        $paginated = SavingsGoal::where('account_id', $account->id)
            ->orderByDesc('id')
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

    public function storeSaving(Request $request, Account $account): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'target_amount' => ['nullable', 'numeric', 'min:0'],
            'target_date' => ['nullable', 'date'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $goal = SavingsGoal::create([
            'account_id' => $account->id,
            'name' => $data['name'],
            'target_amount' => isset($data['target_amount']) ? number_format((float) $data['target_amount'], 4, '.', '') : null,
            'current_amount' => '0.0000',
            'currency' => $account->base_currency,
            'target_date' => $data['target_date'] ?? null,
            'notes' => $data['notes'] ?? null,
            'status' => 'active',
        ]);

        return response()->json(['data' => $goal], 201);
    }

    public function destroySaving(Account $account, SavingsGoal $goal, LedgerService $ledger): JsonResponse
    {
        if ($goal->account_id !== $account->id) {
            return response()->json(['message' => 'পাওয়া যায়নি।'], 404);
        }

        $ledger->deleteSavingsGoal($account, $goal);

        return response()->json(null, 204);
    }

    public function contributeSaving(
        Request $request,
        Account $account,
        SavingsGoal $goal,
        LedgerService $ledger,
        IdempotencyService $idempotency
    ): JsonResponse {
        if ($goal->account_id !== $account->id) {
            return response()->json(['message' => 'পাওয়া যায়নি।'], 404);
        }

        $data = $request->validate([
            'type' => ['required', 'in:deposit,withdraw'],
            'amount' => ['required', 'numeric', 'gt:0'],
            'wallet_id' => ['nullable', 'integer'],
        ]);

        return $idempotency->run(
            $request,
            "accounts/{$account->id}/savings/{$goal->id}/contributions",
            function () use ($ledger, $account, $goal, $data) {
                $updated = $ledger->contributeSaving(
                    $account,
                    $goal,
                    $data['type'],
                    (string) $data['amount'],
                    isset($data['wallet_id']) ? (int) $data['wallet_id'] : null
                );

                return [
                    'body' => ['data' => $updated],
                    'status' => 200,
                ];
            }
        );
    }

    // --- TASKS ---
    public function tasks(Request $request, Account $account): JsonResponse
    {
        $status = $request->query('status', 'ongoing');
        $query = Task::where('account_id', $account->id)->where('status', $status);

        if ($q = trim((string) $request->query('q', ''))) {
            $query->where('title', 'like', "%{$q}%");
        }

        $perPage = min(100, max(1, (int) $request->query('per_page', 30)));
        $paginated = $query->orderByDesc('id')->paginate($perPage);

        return response()->json([
            'data' => $paginated->items(),
            'meta' => [
                'current_page' => $paginated->currentPage(),
                'last_page' => $paginated->lastPage(),
                'per_page' => $paginated->perPage(),
                'total' => $paginated->total(),
            ],
            'counts' => [
                'ongoing' => Task::where('account_id', $account->id)->where('status', 'ongoing')->count(),
                'completed' => Task::where('account_id', $account->id)->where('status', 'completed')->count(),
            ],
        ]);
    }

    public function storeTask(Request $request, Account $account): JsonResponse
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:200'],
            'description' => ['nullable', 'string', 'max:1000'],
            'priority' => ['nullable', 'in:low,medium,high'],
            'due_date' => ['nullable', 'date'],
        ]);

        $task = Task::create([
            'account_id' => $account->id,
            'title' => $data['title'],
            'description' => $data['description'] ?? null,
            'priority' => $data['priority'] ?? 'medium',
            'due_date' => $data['due_date'] ?? null,
            'status' => 'ongoing',
        ]);

        return response()->json(['data' => $task], 201);
    }

    public function toggleTask(Account $account, Task $task): JsonResponse
    {
        if ($task->account_id !== $account->id) {
            return response()->json(['message' => 'পাওয়া যায়নি।'], 404);
        }
        $next = $task->status === 'completed' ? 'ongoing' : 'completed';
        $task->update([
            'status' => $next,
            'completed_at' => $next === 'completed' ? now() : null,
        ]);

        return response()->json(['data' => $task]);
    }

    public function destroyTask(Account $account, Task $task): JsonResponse
    {
        if ($task->account_id !== $account->id) {
            return response()->json(['message' => 'পাওয়া যায়নি।'], 404);
        }
        $task->delete();

        return response()->json(null, 204);
    }

    // --- NOTES ---
    public function notes(Request $request, Account $account): JsonResponse
    {
        $perPage = min(100, max(1, (int) $request->query('per_page', 24)));
        $paginated = Note::where('account_id', $account->id)
            ->orderByDesc('is_pinned')
            ->orderByDesc('updated_at')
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

    public function storeNote(Request $request, Account $account): JsonResponse
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:200'],
            'body' => ['nullable', 'string', 'max:10000'],
            'is_pinned' => ['nullable', 'boolean'],
            'color' => ['nullable', 'string', 'max:20'],
        ]);

        $note = Note::create([
            'account_id' => $account->id,
            'title' => $data['title'],
            'body' => $data['body'] ?? null,
            'is_pinned' => (bool) ($data['is_pinned'] ?? false),
            'color' => $data['color'] ?? null,
        ]);

        return response()->json(['data' => $note], 201);
    }

    public function updateNote(Request $request, Account $account, Note $note): JsonResponse
    {
        if ($note->account_id !== $account->id) {
            return response()->json(['message' => 'পাওয়া যায়নি।'], 404);
        }
        $data = $request->validate([
            'title' => ['required', 'string', 'max:200'],
            'body' => ['nullable', 'string', 'max:10000'],
            'is_pinned' => ['nullable', 'boolean'],
            'color' => ['nullable', 'string', 'max:20'],
        ]);
        $note->update($data);

        return response()->json(['data' => $note]);
    }

    public function destroyNote(Account $account, Note $note): JsonResponse
    {
        if ($note->account_id !== $account->id) {
            return response()->json(['message' => 'পাওয়া যায়নি।'], 404);
        }
        $note->delete();

        return response()->json(null, 204);
    }
}
