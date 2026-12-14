<?php

namespace App\Http\Controllers\Api\V1;

use App\Domain\GotenbergPdfService;
use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\GeneratedReport;
use App\Models\ReportSetting;
use App\Models\Transaction;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

class ReportController extends Controller
{
    public function settings(Account $account): JsonResponse
    {
        $settings = $account->reportSettings()->firstOrCreate(
            ['account_id' => $account->id],
            [
                'company_name' => $account->name,
                'currency_symbol' => $account->settings?->custom_currency_symbol ?? '৳',
                'entry_order' => 'chronological',
                'report_locale' => 'bn',
            ]
        );

        return response()->json(['data' => $settings]);
    }

    public function updateSettings(Request $request, Account $account): JsonResponse
    {
        $data = $request->validate([
            'company_name' => ['nullable', 'string', 'max:150'],
            'subtitle' => ['nullable', 'string', 'max:200'],
            'phone' => ['nullable', 'string', 'max:40'],
            'email' => ['nullable', 'email', 'max:150'],
            'address' => ['nullable', 'string', 'max:300'],
            'signer_name' => ['nullable', 'string', 'max:120'],
            'signer_designation' => ['nullable', 'string', 'max:120'],
            'currency_symbol' => ['nullable', 'string', 'max:10'],
            'entry_order' => ['required', 'in:chronological,income_first'],
            'report_locale' => ['required', 'in:bn,en'],
            'logo' => ['nullable', 'file', 'mimes:png,jpg,jpeg,webp', 'max:2048'],
            'signature' => ['nullable', 'file', 'mimes:png,jpg,jpeg,webp', 'max:2048'],
        ]);

        $settings = ReportSetting::firstOrCreate(['account_id' => $account->id]);

        if ($request->hasFile('logo')) {
            if ($settings->logo_path) {
                Storage::disk('public')->delete($settings->logo_path);
            }
            $ext = $request->file('logo')->guessExtension() ?: 'png';
            $path = $request->file('logo')->storeAs("reports/{$account->id}", 'logo-' . Str::random(10) . ".{$ext}", 'public');
            $settings->logo_path = $path;
        }

        if ($request->hasFile('signature')) {
            if ($settings->signature_path) {
                Storage::disk('public')->delete($settings->signature_path);
            }
            $ext = $request->file('signature')->guessExtension() ?: 'png';
            $path = $request->file('signature')->storeAs("reports/{$account->id}", 'sig-' . Str::random(10) . ".{$ext}", 'public');
            $settings->signature_path = $path;
        }

        $settings->fill([
            'company_name' => $data['company_name'] ?? null,
            'subtitle' => $data['subtitle'] ?? null,
            'phone' => $data['phone'] ?? null,
            'email' => $data['email'] ?? null,
            'address' => $data['address'] ?? null,
            'signer_name' => $data['signer_name'] ?? null,
            'signer_designation' => $data['signer_designation'] ?? null,
            'currency_symbol' => $data['currency_symbol'] ?: '৳',
            'entry_order' => $data['entry_order'],
            'report_locale' => $data['report_locale'],
        ])->save();

        return response()->json(['data' => $settings]);
    }

    public function summary(Request $request, Account $account): JsonResponse
    {
        $type = $request->query('type', 'both');
        $dateFrom = $request->query('date_from', now()->startOfMonth()->toDateString());
        $dateTo = $request->query('date_to', now()->toDateString());

        $query = Transaction::where('account_id', $account->id)
            ->with('category')
            ->whereBetween('occurred_at', [$dateFrom, $dateTo]);

        if (in_array($type, ['income', 'expense'], true)) {
            $query->where('type', $type);
        }

        $rows = $query->get();
        $totalIncome = '0.0000';
        $totalExpense = '0.0000';
        $buckets = [];

        foreach ($rows as $r) {
            if ($r->type === 'income') {
                $totalIncome = bcadd($totalIncome, (string) $r->base_amount, 4);
            } else {
                $totalExpense = bcadd($totalExpense, (string) $r->base_amount, 4);
            }
            $label = $r->category?->name_bn ?: ($r->category?->name ?: ($r->type === 'income' ? 'অন্যান্য আয়' : 'অন্যান্য ব্যয়'));
            $key = $r->type . '|' . $label;
            if (! isset($buckets[$key])) {
                $buckets[$key] = [
                    'category_name' => $label,
                    'type' => $r->type,
                    'total' => '0.0000',
                    'count' => 0,
                ];
            }
            $buckets[$key]['total'] = bcadd($buckets[$key]['total'], (string) $r->base_amount, 4);
            $buckets[$key]['count']++;
        }

        return response()->json([
            'total_income' => $totalIncome,
            'total_expense' => $totalExpense,
            'net_balance' => bcsub($totalIncome, $totalExpense, 4),
            'categories' => array_values($buckets),
        ]);
    }

    public function generatePdf(Request $request, Account $account, GotenbergPdfService $pdf): JsonResponse
    {
        $data = $request->validate([
            'type' => ['required', 'in:income,expense,both'],
            'range_type' => ['required', 'in:daily,monthly,yearly,custom'],
            'date_from' => ['required', 'date'],
            'date_to' => ['required', 'date', 'after_or_equal:date_from'],
        ]);

        $settings = $account->reportSettings()->firstOrCreate(
            ['account_id' => $account->id],
            ['company_name' => $account->name, 'currency_symbol' => '৳', 'entry_order' => 'chronological', 'report_locale' => 'bn']
        );

        $query = Transaction::where('account_id', $account->id)
            ->with('category')
            ->whereBetween('occurred_at', [$data['date_from'], $data['date_to']]);

        if ($data['type'] !== 'both') {
            $query->where('type', $data['type']);
        }

        $rows = $query->orderBy('occurred_at')->orderBy('id')->get();
        if ($settings->entry_order === 'income_first') {
            $rows = $rows->where('type', 'income')->concat($rows->where('type', 'expense'))->values();
        }

        $totalIncome = '0.0000';
        $totalExpense = '0.0000';
        foreach ($rows as $r) {
            if ($r->type === 'income') {
                $totalIncome = bcadd($totalIncome, (string) $r->base_amount, 4);
            } else {
                $totalExpense = bcadd($totalExpense, (string) $r->base_amount, 4);
            }
        }

        $logoDataUri = $this->toDataUri($settings->logo_path);
        $signatureDataUri = $this->toDataUri($settings->signature_path);
        $fontRegularDataUri = $this->fontDataUri(resource_path('fonts/NotoSansBengali-Regular.ttf'));
        $fontBoldDataUri = $this->fontDataUri(resource_path('fonts/NotoSansBengali-Bold.ttf'));

        $html = view('pdf.report', [
            'account' => $account,
            'settings' => $settings,
            'rows' => $rows,
            'dateFrom' => $data['date_from'],
            'dateTo' => $data['date_to'],
            'totalIncome' => $totalIncome,
            'totalExpense' => $totalExpense,
            'netBalance' => bcsub($totalIncome, $totalExpense, 4),
            'symbol' => $settings->currency_symbol ?: '৳',
            'logoDataUri' => $logoDataUri,
            'signatureDataUri' => $signatureDataUri,
            'fontRegularDataUri' => $fontRegularDataUri,
            'fontBoldDataUri' => $fontBoldDataUri,
        ])->render();

        $binary = $pdf->renderHtmlToPdf($html);
        $fileName = "generated/{$account->id}/report-" . Str::uuid() . '.pdf';
        Storage::disk('local')->put($fileName, $binary);

        $record = GeneratedReport::create([
            'account_id' => $account->id,
            'user_id' => $request->user()->id,
            'type' => $data['type'],
            'range_type' => $data['range_type'],
            'date_from' => $data['date_from'],
            'date_to' => $data['date_to'],
            'file_path' => $fileName,
            'status' => 'ready',
            'expires_at' => now()->addHours(24),
        ]);

        return response()->json([
            'id' => $record->id,
            'download_url' => "/api/v1/accounts/{$account->id}/reports/{$record->id}/download",
        ], 201);
    }

    public function download(Account $account, GeneratedReport $report): Response
    {
        if ($report->account_id !== $account->id) {
            return response()->json(['message' => 'রিপোর্ট পাওয়া যায়নি।'], 404);
        }

        if ($report->expires_at && $report->expires_at->isPast()) {
            return response()->json(['message' => 'রিপোর্টটির মেয়াদ শেষ হয়ে গেছে। অনুগ্রহ করে নতুন রিপোর্ট তৈরি করুন।'], 410);
        }

        if (! $report->file_path || ! Storage::disk('local')->exists($report->file_path)) {
            return response()->json(['message' => 'রিপোর্ট পাওয়া যায়নি।'], 404);
        }

        return Storage::disk('local')->download(
            $report->file_path,
            "aybay-report-{$report->date_from->format('Ymd')}-{$report->date_to->format('Ymd')}.pdf",
            ['Content-Type' => 'application/pdf']
        );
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

    private function toDataUri(?string $publicPath): ?string
    {
        if (! $publicPath || ! Storage::disk('public')->exists($publicPath)) {
            return null;
        }
        $mime = Storage::disk('public')->mimeType($publicPath) ?: 'image/png';
        $content = Storage::disk('public')->get($publicPath);
        return 'data:' . $mime . ';base64,' . base64_encode($content);
    }
}
