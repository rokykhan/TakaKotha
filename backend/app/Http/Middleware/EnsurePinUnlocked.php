<?php

namespace App\Http\Middleware;

use App\Models\UserSecurity;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsurePinUnlocked
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if (! $user) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        // Always read fresh security state so cached user relations can never bypass PIN lock
        $security = UserSecurity::where('user_id', $user->id)->first();
        if (! $security || ! $security->pin_enabled) {
            return $next($request);
        }

        $verified = $request->hasSession() && $request->session()->get('pin_verified') === true;
        if (! $verified) {
            return response()->json([
                'message' => 'পিন লক চালু আছে। এগিয়ে যেতে ৪ সংখ্যার পিন যাচাই করুন।',
                'pin_required' => true,
            ], 423);
        }

        return $next($request);
    }
}
