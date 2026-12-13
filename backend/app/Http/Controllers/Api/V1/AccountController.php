<?php

namespace App\Http\Controllers\Api\V1;

use App\Domain\AccountProvisioner;
use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\AppNotification;
use App\Models\FamilyInvitation;
use App\Models\User;
use App\Notifications\FamilyInvitationNotification;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class AccountController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $accounts = $request->user()->accounts()->with('settings')->get()->map(fn ($acc) => [
            'id' => $acc->id,
            'owner_id' => $acc->owner_id,
            'name' => $acc->name,
            'kind' => $acc->kind,
            'base_currency' => $acc->base_currency,
            'is_archived' => $acc->is_archived,
            'role' => $acc->pivot->role,
            'settings' => $acc->settings,
        ]);

        return response()->json(['data' => $accounts]);
    }

    public function store(Request $request, AccountProvisioner $provisioner): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'kind' => ['required', 'in:personal,business,family'],
            'base_currency' => ['required', 'string', 'max:10'],
        ]);

        $account = $provisioner->provision(
            $request->user(),
            $data['name'],
            $data['kind'],
            strtoupper($data['base_currency'])
        );

        return response()->json([
            'data' => [
                'id' => $account->id,
                'owner_id' => $account->owner_id,
                'name' => $account->name,
                'kind' => $account->kind,
                'base_currency' => $account->base_currency,
                'is_archived' => false,
                'role' => 'owner',
                'settings' => $account->settings,
            ],
        ], 201);
    }

    public function updateSettings(Request $request, Account $account): JsonResponse
    {
        $data = $request->validate([
            'custom_currency_symbol' => ['sometimes', 'string', 'max:10'],
            'auto_category_enabled' => ['sometimes', 'boolean'],
            'multi_currency_enabled' => ['sometimes', 'boolean'],
            'carryover_mode' => ['sometimes', 'in:none,net_balance,wallet_balances'],
            'sms_enabled' => ['sometimes', 'boolean'],
            'sms_template' => ['nullable', 'string', 'max:500'],
        ]);

        $settings = $account->settings()->firstOrCreate(['account_id' => $account->id]);
        $settings->fill($data)->save();

        return response()->json(['data' => $settings]);
    }

    public function members(Account $account): JsonResponse
    {
        $members = $account->members()->get()->map(fn ($u) => [
            'id' => $u->id,
            'user_id' => $u->id,
            'name' => $u->name,
            'email' => $u->email,
            'role' => $u->pivot->role,
            'joined_at' => $u->pivot->created_at?->toISOString(),
        ]);

        return response()->json(['data' => $members]);
    }

    public function updateMemberRole(Request $request, Account $account, User $member): JsonResponse
    {
        $data = $request->validate([
            'role' => ['required', 'in:admin,editor,viewer'],
        ]);

        $target = $account->members()->where('users.id', $member->id)->first();
        if (! $target) {
            return response()->json(['message' => 'সদস্য পাওয়া যায়নি।'], 404);
        }

        if ($member->id === $account->owner_id || $target->pivot->role === 'owner') {
            return response()->json(['message' => 'অ্যাকাউন্টের মালিকের ভূমিকা পরিবর্তন করা যাবে না।'], 422);
        }

        $actorRole = (string) $request->attributes->get('account_role');
        if ($actorRole === 'admin' && ($target->pivot->role === 'admin' || $data['role'] === 'admin')) {
            return response()->json(['message' => 'শুধুমাত্র অ্যাকাউন্টের মালিক Admin ভূমিকা পরিবর্তন করতে পারবেন।'], 403);
        }

        $account->members()->updateExistingPivot($member->id, ['role' => $data['role']]);

