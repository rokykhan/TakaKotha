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

