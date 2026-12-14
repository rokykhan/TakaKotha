<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\AppNotification;
use App\Models\DueRecord;
use App\Models\DueShareLink;
use App\Models\Person;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/**
 * Two-sided due book: a private link where the other person sees only their own
 * dues and says whether they agree. A reply never changes any amount.
 */
class DueShareController extends Controller
{
    private const VALID_DAYS = 30;

    public function status(Account $account, int $person): JsonResponse
    {
        $person = $this->person($account, $person);
        $link = $this->activeLinks($account, $person)->latest('id')->first();

        return response()->json(['data' => $link ? $this->describe($link, $account, $person) : null]);
    }

    public function store(Request $request, Account $account, int $person): JsonResponse
    {
        $person = $this->person($account, $person);
        // One live link per person: a new one switches off the old one.
        $this->activeLinks($account, $person)->update(['revoked_at' => now()]);

        $token = Str::random(48);
        $link = DueShareLink::create([
            'account_id' => $account->id,
            'person_id' => $person->id,
            'created_by' => $request->user()->id,
            'token_hash' => hash('sha256', $token),
            'expires_at' => now()->addDays(self::VALID_DAYS),
        ]);

        // The token is returned once; only its hash is stored.
        return response()->json(['token' => $token, 'data' => $this->describe($link, $account, $person)], 201);
    }

    public function revoke(Account $account, int $person): JsonResponse
    {
        $this->activeLinks($account, $this->person($account, $person))->update(['revoked_at' => now()]);

        return response()->json(null, 204);
    }

    /** Public. The token travels in the body so it stays out of server access logs. */
    public function view(Request $request): JsonResponse
    {
        [$link, $account, $person] = $this->resolve($request);
        $dues = $this->dues($account, $person);

        return response()->json([
            'from' => $account->name,
            'to' => $person->name,
            'currency' => $account->base_currency,
            'expires_at' => $link->expires_at->toISOString(),
            'fingerprint' => $this->fingerprint($dues),
            'response' => $link->response,
            'response_outdated' => $link->response !== null && $link->response_fingerprint !== $this->fingerprint($dues),
            // "you_pay" is from the reader's side: the account's receivable is what they owe.
            'you_pay' => $this->remaining($dues, 'receivable'),
            'you_get' => $this->remaining($dues, 'payable'),
            'entries' => $dues->map(fn (DueRecord $d) => [
                'date' => $d->occurred_at->format('Y-m-d'),
                'due_date' => $d->due_date?->format('Y-m-d'),
                'you_pay' => $d->direction === 'receivable',
                'amount' => (string) $d->amount,
                'paid' => (string) $d->settled_amount,
                'remaining' => $d->remaining_amount,
            ])->values(),
        ])->header('Cache-Control', 'no-store');
    }

    public function respond(Request $request): JsonResponse
    {
        $data = $request->validate([
            'response' => ['required', 'in:confirmed,disputed'],
            'note' => ['nullable', 'string', 'max:500'],
            'fingerprint' => ['required', 'string'],
        ]);
        [$link, $account, $person] = $this->resolve($request);

        if (! hash_equals($this->fingerprint($this->dues($account, $person)), $data['fingerprint'])) {
            return response()->json(['message' => 'হিসাবটি এর মধ্যে বদলেছে। আবার দেখে উত্তর দিন।'], 409);
        }

        $changed = $link->response !== $data['response'] || $link->response_fingerprint !== $data['fingerprint'];
        $link->update([
            'response' => $data['response'],
            'response_note' => $data['note'] ?? null,
            'response_fingerprint' => $data['fingerprint'],
            'responded_at' => now(),
        ]);

        if ($changed && $link->created_by) {
            AppNotification::create([
                'user_id' => $link->created_by,
                'type' => 'due_response',
                'title' => $data['response'] === 'confirmed' ? 'হিসাব মিলেছে' : 'হিসাবে আপত্তি',
                'body' => $data['response'] === 'confirmed'
                    ? "{$person->name} \"{$account->name}\" এর হিসাব ঠিক আছে বলেছেন।"
                    : "{$person->name} বলেছেন হিসাবে ভুল আছে।".(! empty($data['note']) ? " মন্তব্য: {$data['note']}" : ''),
            ]);
        }

        return response()->json(['message' => 'আপনার উত্তর পাঠানো হয়েছে।']);
    }

    private function person(Account $account, int $id): Person
    {
        return Person::where('account_id', $account->id)->findOrFail($id);
    }

    private function activeLinks(Account $account, Person $person)
    {
        return DueShareLink::where('account_id', $account->id)
            ->where('person_id', $person->id)
            ->whereNull('revoked_at')
            ->where('expires_at', '>', now());
    }

    private function resolve(Request $request): array
    {
        $token = (string) $request->validate(['token' => ['required', 'string', 'size:48']])['token'];
        $link = DueShareLink::where('token_hash', hash('sha256', $token))
            ->whereNull('revoked_at')
            ->where('expires_at', '>', now())
            ->first();
        $account = $link ? Account::find($link->account_id) : null;
        $person = $account ? Person::where('account_id', $account->id)->find($link->person_id) : null;

        abort_unless($account && $person && $account->owner()->exists(), 404, 'লিংকটি আর সক্রিয় নয়।');

        return [$link, $account, $person];
    }

    private function dues(Account $account, Person $person)
    {
        return DueRecord::where('account_id', $account->id)
            ->where('person_id', $person->id)
            ->orderByDesc('occurred_at')
            ->orderByDesc('id')
            ->get();
    }

    private function fingerprint($dues): string
    {
        return hash('sha256', $dues->map(fn ($d) => "{$d->id}:{$d->direction}:{$d->amount}:{$d->settled_amount}")->implode('|'));
    }

    private function remaining($dues, string $direction): string
    {
        return $dues->where('direction', $direction)
            ->reduce(fn (string $sum, $d) => bcadd($sum, $d->remaining_amount, 4), '0.0000');
    }

    private function describe(DueShareLink $link, Account $account, Person $person): array
    {
        return [
            'expires_at' => $link->expires_at->toISOString(),
            'response' => $link->response,
            'response_note' => $link->response_note,
            'responded_at' => $link->responded_at?->toISOString(),
            'response_outdated' => $link->response !== null
                && $link->response_fingerprint !== $this->fingerprint($this->dues($account, $person)),
        ];
    }
}
