<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\PriceRecord;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Price per unit of things bought again and again. It does not touch the ledger. */
class PriceController extends Controller
{
    public function index(Account $account): JsonResponse
    {
        $items = PriceRecord::where('account_id', $account->id)
            ->orderByDesc('bought_at')
            ->orderByDesc('id')
            ->get()
            ->groupBy(fn ($r) => $r->item.'|'.$r->unit)
            ->map(function ($records) {
                $price = fn ($r) => (float) $r->total / (float) $r->quantity;
                $latest = $records[0];
                $previous = $records[1] ?? null;

                return [
                    'id' => $latest->id,
                    'item' => $latest->item,
                    'unit' => $latest->unit,
                    'price' => number_format($price($latest), 2, '.', ''),
                    'previous_price' => $previous ? number_format($price($previous), 2, '.', '') : null,
                    'bought_at' => $latest->bought_at->toDateString(),
                ];
            })
            ->values();

        return response()->json(['data' => $items]);
    }

    public function store(Request $request, Account $account): JsonResponse
    {
        $data = $request->validate([
            'item' => ['required', 'string', 'max:80'],
            'unit' => ['required', 'string', 'max:20'],
            'quantity' => ['required', 'numeric', 'min:0.001', 'max:999999'],
            'total' => ['required', 'numeric', 'gt:0', 'max:999999999'],
            'bought_at' => ['required', 'date'],
        ]);

        $record = PriceRecord::create(['account_id' => $account->id, 'item' => trim($data['item'])] + $data);

        return response()->json(['data' => $record], 201);
    }

    public function destroy(Account $account, int $record): JsonResponse
    {
        PriceRecord::where('account_id', $account->id)->findOrFail($record)->delete();

        return response()->json(['message' => 'মুছে ফেলা হয়েছে।']);
    }
}
