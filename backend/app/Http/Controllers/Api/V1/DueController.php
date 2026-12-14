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

        return $idempotency->run(
            $request,
            "accounts/{$account->id}/dues/{$due->id}/settle",
            function () use ($ledger, $account, $due, $data) {
                $settled = $ledger->settleDue(
                    $account,
                    $due,
                    (string) $data['amount'],
                    isset($data['wallet_id']) ? (int) $data['wallet_id'] : null
                );

                return [
                    'body' => ['data' => $settled],
                    'status' => 200,
                ];
            }
        );
    }

    public function remindSms(
        Request $request,
        Account $account,
        DueRecord $due,
        SmsProviderInterface $sms,
        IdempotencyService $idempotency
    ): JsonResponse {
        if ($due->account_id !== $account->id) {
            return response()->json(['message' => 'পাওয়া যায়নি।'], 404);
        }

        $due->load('person');
        if (! $due->person?->phone) {
            return response()->json(['message' => 'এই ব্যক্তির মোবাইল নম্বর নেই।'], 422);
        }

        $settings = $account->settings;
        if ($settings && ! $settings->sms_enabled) {
            return response()->json(['message' => 'এই অ্যাকাউন্টে SMS তাগাদা বন্ধ রাখা হয়েছে।'], 422);
        }

        return $idempotency->run(
            $request,
            "accounts/{$account->id}/dues/{$due->id}/remind-sms",
            function () use ($account, $due, $settings, $sms) {
                $template = $settings?->sms_template ?: 'প্রিয় {person_name}, আপনার {amount} টাকা {direction} বাকি রয়েছে। ধন্যবাদ — {account_name}';
                $remaining = bcsub((string) $due->amount, (string) $due->settled_amount, 2);

                $body = strtr($template, [
                    '{person_name}' => $due->person->name,
                    '{amount}' => $remaining,
                    '{direction}' => $due->direction === 'receivable' ? 'পাওনা' : 'দেনা',
                    '{due_date}' => $due->due_date?->format('Y-m-d') ?? '',
                    '{account_name}' => $account->name,
                ]);

                $log = SmsLog::create([
                    'account_id' => $account->id,
                    'person_id' => $due->person_id,
                    'due_record_id' => $due->id,
                    'provider' => $sms->name(),
                    'to_phone' => $due->person->phone,
                    'body' => $body,
                    'status' => 'queued',
                    'stars_cost' => 0,
                ]);

                SendDueSmsReminderJob::dispatch($log->id)->afterCommit();
                $fresh = $log->fresh();

                return [
                    'body' => [
                        'message' => $sms->name() === 'log'
                            ? 'তাগাদা SMS কিউতে যুক্ত হয়েছে (ডেভ মোডে LogSmsProvider ব্যবহার করা হয়েছে)।'
                            : 'তাগাদা SMS পাঠানোর জন্য কিউতে যুক্ত করা হয়েছে।',
                        'data' => $fresh,
                    ],
                    'status' => 200,
                ];
            }
        );
    }

    public function shareText(Account $account, DueRecord $due): JsonResponse
    {
        if ($due->account_id !== $account->id) {
            return response()->json(['message' => 'পাওয়া যায়নি।'], 404);
        }

        $due->load(['person', 'settlements']);
        $symbol = $account->settings?->custom_currency_symbol ?: '৳';
        $remaining = bcsub((string) $due->amount, (string) $due->settled_amount, 2);
        $dirLabel = $due->direction === 'receivable' ? 'পাওনা' : 'দেনা';

        $lines = [
            "আসসালামু আলাইকুম {$due->person?->name},",
            "{$account->name} থেকে আপনার {$dirLabel} হিসাবের সারসংক্ষেপ:",
            "• মোট: {$symbol}" . number_format((float) $due->amount, 2),
            "• পরিশোধিত: {$symbol}" . number_format((float) $due->settled_amount, 2),
            "• বাকি: {$symbol}" . number_format((float) $remaining, 2),
        ];

        if ($due->due_date) {
            $lines[] = "• পরিশোধের সম্ভাব্য তারিখ: {$due->due_date->format('Y-m-d')}";
        }
        if ($due->note) {
            $lines[] = "• নোট: {$due->note}";
        }
        $lines[] = "ধন্যবাদ — {$account->name} (টাকাকথা)";

        $text = implode("\n", $lines);
        $rawPhone = preg_replace('/\D+/', '', (string) ($due->person?->phone ?? ''));
        $waPhone = $rawPhone !== ''
            ? (str_starts_with($rawPhone, '88') ? $rawPhone : (str_starts_with($rawPhone, '0') ? '88' . $rawPhone : $rawPhone))
            : null;

        return response()->json([
            'text' => $text,
            'whatsapp_url' => $waPhone
                ? "https://wa.me/{$waPhone}?text=" . rawurlencode($text)
                : 'https://wa.me/?text=' . rawurlencode($text),
            'statement_pdf_url' => "/api/v1/accounts/{$account->id}/dues/{$due->id}/statement/pdf",
        ]);
    }

    public function statementPdf(Account $account, DueRecord $due, GotenbergPdfService $pdf): Response
    {
        if ($due->account_id !== $account->id) {
            return response()->json(['message' => 'পাওয়া যায়নি।'], 404);
        }

        $due->load(['person', 'settlements']);
        $symbol = $account->settings?->custom_currency_symbol ?: '৳';
        $remaining = bcsub((string) $due->amount, (string) $due->settled_amount, 4);

        $fontRegular = $this->fontDataUri(resource_path('fonts/NotoSansBengali-Regular.ttf'));
        $fontBold = $this->fontDataUri(resource_path('fonts/NotoSansBengali-Bold.ttf'));

        $html = view('pdf.due-statement', [
            'account' => $account,
            'due' => $due,
            'settlements' => $due->settlements->sortByDesc('settled_at')->values(),
            'remaining' => $remaining,
            'symbol' => $symbol,
            'fontRegularDataUri' => $fontRegular,
            'fontBoldDataUri' => $fontBold,
        ])->render();

        $binary = $pdf->renderHtmlToPdf($html);

        return response($binary, 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => "attachment; filename=\"due-statement-{$due->id}.pdf\"",
        ]);
    }

    private function fontDataUri(string $absolutePath): ?string
    {
        if (! is_file($absolutePath) || ! is_readable($absolutePath)) {
            return null;
        }
        $bytes = file_get_contents($absolutePath);
        if ($bytes === false) {
            return null;
        }
        return 'data:font/truetype;charset=utf-8;base64,' . base64_encode($bytes);
    }
}
