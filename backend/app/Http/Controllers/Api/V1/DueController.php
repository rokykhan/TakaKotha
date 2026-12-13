<?php

namespace App\Http\Controllers\Api\V1;

use App\Contracts\SmsProviderInterface;
use App\Domain\GotenbergPdfService;
use App\Domain\IdempotencyService;
use App\Domain\LedgerService;
use App\Http\Controllers\Controller;
use App\Jobs\SendDueSmsReminderJob;
use App\Models\Account;
use App\Models\DueRecord;
use App\Models\Person;
use App\Models\SmsLog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class DueController extends Controller
{
    public function people(Request $request, Account $account): JsonResponse
    {
        $perPage = min(100, max(1, (int) $request->query('per_page', 50)));
        $query = Person::where('account_id', $account->id)->orderBy('name');

        if ($q = trim((string) $request->query('q', ''))) {
            $query->where(function ($sub) use ($q) {
                $sub->where('name', 'like', "%{$q}%")
                    ->orWhere('phone', 'like', "%{$q}%");
            });
        }

        $paginated = $query->paginate($perPage);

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

    public function storePerson(Request $request, Account $account): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'phone' => ['nullable', 'string', 'max:30'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $person = Person::create([
            'account_id' => $account->id,
            'name' => $data['name'],
            'phone' => $data['phone'] ?? null,
            'notes' => $data['notes'] ?? null,
        ]);

        return response()->json(['data' => $person], 201);
    }

    public function index(Request $request, Account $account): JsonResponse
    {
        $direction = $request->query('direction');
        $query = DueRecord::where('account_id', $account->id)->with('person');

        if (in_array($direction, ['receivable', 'payable'], true)) {
            $query->where('direction', $direction);
        }

        $perPage = min(100, max(1, (int) $request->query('per_page', 25)));
        $paginated = $query->orderByDesc('occurred_at')->orderByDesc('id')->paginate($perPage);

        $allOpen = DueRecord::where('account_id', $account->id)->where('status', '!=', 'settled')->get();
        $receivable = '0.0000';
        $payable = '0.0000';
        foreach ($allOpen as $d) {
            $rem = bcsub((string) $d->amount, (string) $d->settled_amount, 4);
            if ($d->direction === 'receivable') {
                $receivable = bcadd($receivable, $rem, 4);
            } else {
                $payable = bcadd($payable, $rem, 4);
            }
        }

        return response()->json([
            'summary' => [
                'receivable_total' => $receivable,
                'payable_total' => $payable,
                'net_total' => bcsub($receivable, $payable, 4),
                'open_count' => $allOpen->count(),
            ],
            'dues' => $paginated->items(),
            'meta' => [
                'current_page' => $paginated->currentPage(),
                'last_page' => $paginated->lastPage(),
                'per_page' => $paginated->perPage(),
                'total' => $paginated->total(),
            ],
        ]);
    }

    public function store(Request $request, Account $account): JsonResponse
    {
        $data = $request->validate([
            'person_id' => ['required', 'integer'],
            'direction' => ['required', 'in:receivable,payable'],
            'amount' => ['required', 'numeric', 'gt:0'],
            'due_date' => ['nullable', 'date'],
            'note' => ['nullable', 'string', 'max:500'],
            'occurred_at' => ['required', 'date'],
        ]);

        Person::where('account_id', $account->id)->findOrFail($data['person_id']);

        $due = DueRecord::create([
            'account_id' => $account->id,
            'person_id' => $data['person_id'],
            'direction' => $data['direction'],
            'amount' => number_format((float) $data['amount'], 4, '.', ''),
            'settled_amount' => '0.0000',
            'currency' => $account->base_currency,
            'status' => 'open',
            'due_date' => $data['due_date'] ?? null,
            'note' => $data['note'] ?? null,
            'occurred_at' => $data['occurred_at'],
        ]);

        return response()->json(['data' => $due->load('person')], 201);
    }

    public function destroy(Account $account, DueRecord $due, LedgerService $ledger): JsonResponse
    {
        if ($due->account_id !== $account->id) {
            return response()->json(['message' => 'পাওয়া যায়নি।'], 404);
        }

        $ledger->deleteDue($account, $due);

        return response()->json(null, 204);
    }

    public function settle(
        Request $request,
        Account $account,
        DueRecord $due,
        LedgerService $ledger,
        IdempotencyService $idempotency
    ): JsonResponse {
        if ($due->account_id !== $account->id) {
            return response()->json(['message' => 'পাওয়া যায়নি।'], 404);
        }

        $data = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0'],
            'wallet_id' => ['nullable', 'integer'],
        ]);

