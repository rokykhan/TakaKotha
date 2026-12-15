<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\Samity;
use App\Models\SamityMember;
use App\Models\SamityPayment;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Samity / committee tracker. It records who paid; it does not move wallet money. */
class SamityController extends Controller
{
    private const MONTH_RULE = 'regex:/^\d{4}-(0[1-9]|1[0-2])$/';

    public function index(Request $request, Account $account): JsonResponse
    {
        $month = (string) $request->query('month', now('Asia/Dhaka')->format('Y-m'));
        abort_unless(preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $month) === 1, 422);

        $samities = Samity::where('account_id', $account->id)->with('members.payments')->orderByDesc('id')->get();

        return response()->json(['month' => $month, 'data' => $samities->map(function (Samity $s) use ($month) {
            $count = $s->members->count();
            $elapsed = (int) Carbon::parse($s->start_month.'-01')->diffInMonths(Carbon::parse($month.'-01'), false);
            $turn = $count > 0 && $elapsed >= 0 ? $s->members->values()[$elapsed % $count] : null;
            $paid = $s->members->filter(fn ($m) => $m->payments->contains('year_month', $month));

            return [
                'id' => $s->id,
                'name' => $s->name,
                'monthly_amount' => (string) $s->monthly_amount,
                'start_month' => $s->start_month,
                'turn_member_id' => $turn?->id,
                'collected' => bcmul((string) $s->monthly_amount, (string) $paid->count(), 4),
                'expected' => bcmul((string) $s->monthly_amount, (string) $count, 4),
                'members' => $s->members->map(fn ($m) => [
                    'id' => $m->id,
                    'name' => $m->name,
                    'phone' => $m->phone,
                    'paid' => $m->payments->contains('year_month', $month),
                ])->values(),
            ];
        })]);
    }

    public function store(Request $request, Account $account): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'monthly_amount' => ['required', 'numeric', 'gt:0', 'max:999999999'],
            'start_month' => ['required', self::MONTH_RULE],
        ]);

        return response()->json(['data' => Samity::create($data + ['account_id' => $account->id])], 201);
    }

    public function destroy(Account $account, int $samity): JsonResponse
    {
        $this->samity($account, $samity)->delete();

        return response()->json(null, 204);
    }

    public function storeMember(Request $request, Account $account, int $samity): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'phone' => ['nullable', 'string', 'max:30'],
        ]);
        $group = $this->samity($account, $samity);
        $order = (int) SamityMember::where('samity_id', $group->id)->max('turn_order') + 1;

        return response()->json(['data' => SamityMember::create($data + ['samity_id' => $group->id, 'turn_order' => $order])], 201);
    }

    public function destroyMember(Account $account, int $samity, int $member): JsonResponse
    {
        $this->member($account, $samity, $member)->delete();

        return response()->json(null, 204);
    }

    public function setPayment(Request $request, Account $account, int $samity, int $member): JsonResponse
    {
        $data = $request->validate(['month' => ['required', self::MONTH_RULE], 'paid' => ['required', 'boolean']]);
        $row = $this->member($account, $samity, $member);

        if ($data['paid']) {
            SamityPayment::firstOrCreate(['samity_member_id' => $row->id, 'year_month' => $data['month']]);
        } else {
            SamityPayment::where('samity_member_id', $row->id)->where('year_month', $data['month'])->delete();
        }

        return response()->json(['paid' => (bool) $data['paid']]);
    }

    private function samity(Account $account, int $id): Samity
    {
        return Samity::where('account_id', $account->id)->findOrFail($id);
    }

    private function member(Account $account, int $samity, int $member): SamityMember
    {
        return SamityMember::where('samity_id', $this->samity($account, $samity)->id)->findOrFail($member);
    }
}
