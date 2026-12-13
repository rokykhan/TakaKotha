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

        return response()->json([
            'message' => 'সদস্যের ভূমিকা আপডেট হয়েছে।',
            'data' => [
                'id' => $member->id,
                'user_id' => $member->id,
                'name' => $member->name,
                'email' => $member->email,
                'role' => $data['role'],
            ],
        ]);
    }

    public function removeMember(Request $request, Account $account, User $member): JsonResponse
    {
        $target = $account->members()->where('users.id', $member->id)->first();
        if (! $target) {
            return response()->json(['message' => 'সদস্য পাওয়া যায়নি।'], 404);
        }

        if ($member->id === $account->owner_id || $target->pivot->role === 'owner') {
            return response()->json(['message' => 'অ্যাকাউন্টের মালিককে অপসারণ করা যাবে না।'], 422);
        }

        $actor = $request->user();
        $actorRole = (string) $request->attributes->get('account_role');
        $isSelf = $actor->id === $member->id;

        if (! $isSelf) {
            if (! in_array($actorRole, ['owner', 'admin'], true)) {
                return response()->json(['message' => 'এই কাজটি করার অনুমতি আপনার নেই।'], 403);
            }
            if ($actorRole === 'admin' && $target->pivot->role === 'admin') {
                return response()->json(['message' => 'শুধুমাত্র অ্যাকাউন্টের মালিক Admin অপসারণ করতে পারবেন।'], 403);
            }
        }

        $account->members()->detach($member->id);

        return response()->json(null, 204);
    }

    public function invitations(Account $account): JsonResponse
    {
        $invitations = FamilyInvitation::where('account_id', $account->id)
            ->where('status', 'pending')
            ->with('inviter:id,name,email')
            ->orderByDesc('id')
            ->get()
            ->map(fn (FamilyInvitation $inv) => [
                'id' => $inv->id,
                'email' => $inv->email,
                'role' => $inv->role,
                'status' => $inv->status,
                'expires_at' => $inv->expires_at?->toISOString(),
                'invited_by' => $inv->inviter ? [
                    'id' => $inv->inviter->id,
                    'name' => $inv->inviter->name,
                    'email' => $inv->inviter->email,
                ] : null,
                'created_at' => $inv->created_at?->toISOString(),
            ]);

        return response()->json(['data' => $invitations]);
    }

    public function invite(Request $request, Account $account): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'role' => ['required', 'in:admin,editor,viewer'],
        ]);

        $email = strtolower(trim($data['email']));
        $existingUser = User::whereRaw('LOWER(email) = ?', [$email])->first();

        if ($existingUser) {
            if ($existingUser->id === $account->owner_id) {
                throw ValidationException::withMessages([
                    'email' => ['অ্যাকাউন্টের মালিককে আমন্ত্রণ জানানো বা তাঁর ভূমিকা পরিবর্তন করা যাবে না।'],
                ]);
            }

            $existingMember = $account->members()->where('users.id', $existingUser->id)->first();
            if ($existingMember) {
                if ($existingMember->pivot->role === 'owner') {
                    throw ValidationException::withMessages([
                        'email' => ['অ্যাকাউন্টের মালিককে আমন্ত্রণ জানানো বা তাঁর ভূমিকা পরিবর্তন করা যাবে না।'],
                    ]);
                }

                throw ValidationException::withMessages([
                    'email' => ['এই ব্যবহারকারী ইতিমধ্যে এই অ্যাকাউন্টের সদস্য।'],
                ]);
            }
        }

        // Prevent inviting the owner's email even via casing or stale match
        $owner = $account->owner;
        if ($owner && strtolower(trim($owner->email)) === $email) {
            throw ValidationException::withMessages([
                'email' => ['অ্যাকাউন্টের মালিককে আমন্ত্রণ জানানো বা তাঁর ভূমিকা পরিবর্তন করা যাবে না।'],
            ]);
        }

        $invitation = FamilyInvitation::create([
            'account_id' => $account->id,
            'invited_by' => $request->user()->id,
            'email' => $email,
            'role' => $data['role'],
            'token' => Str::random(48),
            'status' => 'pending',
            'expires_at' => now()->addDays(7),
        ]);

        // Notify existing users in-app AND email every invitee (including non-users)
        if ($existingUser) {
            AppNotification::create([
                'user_id' => $existingUser->id,
                'type' => 'family_invitation',
                'title' => 'নতুন অ্যাকাউন্ট আমন্ত্রণ',
                'body' => "{$request->user()->name} আপনাকে \"{$account->name}\" অ্যাকাউন্টে {$data['role']} হিসেবে আমন্ত্রণ জানিয়েছেন।",
            ]);
        }

        Notification::route('mail', $email)->notify(
            new FamilyInvitationNotification($account, $request->user(), $invitation)
        );

        return response()->json([
            'data' => $invitation,
            'message' => 'আমন্ত্রণ পাঠানো হয়েছে। যোগদানের জন্য ব্যবহারকারীর অনুমোদন প্রয়োজন।',
        ], 201);
    }

    public function revokeInvitation(Account $account, FamilyInvitation $invitation): JsonResponse
    {
        if ($invitation->account_id !== $account->id) {
            return response()->json(['message' => 'আমন্ত্রণ পাওয়া যায়নি।'], 404);
        }

        if ($invitation->status !== 'pending') {
            return response()->json(['message' => 'শুধুমাত্র অপেক্ষমাণ আমন্ত্রণ বাতিল করা যাবে।'], 422);
        }

        $invitation->update(['status' => 'revoked']);

        return response()->json(null, 204);
    }

    public function myInvitations(Request $request): JsonResponse
    {
        $user = $request->user();
        $email = strtolower(trim($user->email));
        $isVerified = $user->email_verified_at !== null;

        $invitations = FamilyInvitation::whereRaw('LOWER(email) = ?', [$email])
            ->where('status', 'pending')
            ->where(function ($q) {
                $q->whereNull('expires_at')->orWhere('expires_at', '>', now());
            })
            ->with(['account:id,name,kind,base_currency', 'inviter:id,name,email'])
            ->orderByDesc('id')
            ->get()
            ->map(fn (FamilyInvitation $inv) => [
                'id' => $inv->id,
                // Only expose the secret accept token directly when the user's email is verified;
                // unverified accounts must use the link emailed to the invited address.
                'token' => $isVerified ? $inv->token : null,
                'requires_email_verification' => ! $isVerified,
                'role' => $inv->role,
                'status' => $inv->status,
                'expires_at' => $inv->expires_at?->toISOString(),
                'account' => $inv->account,
                'invited_by' => $inv->inviter,
                'created_at' => $inv->created_at?->toISOString(),
            ]);

        return response()->json(['data' => $invitations]);
    }

    public function acceptInvitation(Request $request, string $token): JsonResponse
    {
        $user = $request->user();
        $userEmail = strtolower(trim($user->email));

        $invitation = FamilyInvitation::where('token', $token)->first();
        if (! $invitation) {
            return response()->json(['message' => 'আমন্ত্রণ পাওয়া যায়নি।'], 404);
        }

        if (strtolower(trim($invitation->email)) !== $userEmail) {
            return response()->json(['message' => 'এই আমন্ত্রণটি আপনার জন্য নয়।'], 403);
        }

        if ($invitation->status !== 'pending') {
            return response()->json(['message' => 'এই আমন্ত্রণটি আর সক্রিয় নয়।'], 422);
        }

        if ($invitation->expires_at && $invitation->expires_at->isPast()) {
            return response()->json(['message' => 'আমন্ত্রণটির মেয়াদ শেষ হয়ে গেছে।'], 422);
        }

        DB::transaction(function () use ($invitation, $user) {
            $locked = FamilyInvitation::where('id', $invitation->id)->lockForUpdate()->firstOrFail();
            if ($locked->status !== 'pending') {
                throw ValidationException::withMessages([
                    'token' => ['এই আমন্ত্রণটি আর সক্রিয় নয়।'],
                ]);
            }

            $account = Account::findOrFail($locked->account_id);
            if ($user->id === $account->owner_id) {
                throw ValidationException::withMessages([
                    'token' => ['আপনি ইতিমধ্যে এই অ্যাকাউন্টের মালিক।'],
                ]);
            }

            $existing = $account->members()->where('users.id', $user->id)->first();
            if (! $existing) {
                $account->members()->attach($user->id, ['role' => $locked->role]);
            }

            $locked->update(['status' => 'accepted']);
        });

        return response()->json(['message' => 'আমন্ত্রণ গ্রহণ করা হয়েছে।']);
    }

    public function declineInvitation(Request $request, string $token): JsonResponse
    {
        $userEmail = strtolower(trim($request->user()->email));

        $invitation = FamilyInvitation::where('token', $token)->first();
        if (! $invitation) {
            return response()->json(['message' => 'আমন্ত্রণ পাওয়া যায়নি।'], 404);
        }

        if (strtolower(trim($invitation->email)) !== $userEmail) {
            return response()->json(['message' => 'এই আমন্ত্রণটি আপনার জন্য নয়।'], 403);
        }

        if ($invitation->status !== 'pending') {
            return response()->json(['message' => 'এই আমন্ত্রণটি আর সক্রিয় নয়।'], 422);
        }

        $invitation->update(['status' => 'declined']);

        return response()->json(['message' => 'আমন্ত্রণ প্রত্যাখ্যান করা হয়েছে।']);
    }
}
