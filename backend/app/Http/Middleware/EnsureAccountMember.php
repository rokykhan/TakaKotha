<?php

namespace App\Http\Middleware;

use App\Models\Account;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureAccountMember
{
    public function handle(Request $request, Closure $next, string ...$allowedRoles): Response
    {
        $accountParam = $request->route('account');
        $account = $accountParam instanceof Account
            ? $accountParam
            : Account::find($accountParam);

        if (! $account) {
            return response()->json(['message' => 'অ্যাকাউন্ট পাওয়া যায়নি।'], 404);
        }

        $user = $request->user();
        if (! $user) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        $membership = $account->members()->where('users.id', $user->id)->first();
        if (! $membership) {
            return response()->json(['message' => 'এই অ্যাকাউন্টে প্রবেশের অনুমতি নেই।'], 403);
        }

        $role = $membership->pivot->role;
        if (! empty($allowedRoles) && ! in_array($role, $allowedRoles, true)) {
            return response()->json(['message' => 'এই কাজটি করার অনুমতি আপনার নেই।'], 403);
        }

        $request->attributes->set('active_account', $account);
        $request->attributes->set('account_role', $role);

        return $next($request);
    }
}
