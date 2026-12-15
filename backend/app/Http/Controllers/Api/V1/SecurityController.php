<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use PragmaRX\Google2FA\Google2FA;

class SecurityController extends Controller
{
    public function overview(Request $request): JsonResponse
    {
        $user = $request->user();
        $sec = $user->security()->firstOrCreate(['user_id' => $user->id]);

        return response()->json([
            'email' => $user->email,
            'phone' => $user->phone,
            'pin_enabled' => (bool) $sec->pin_enabled,
            'two_factor_enabled' => (bool) $sec->two_factor_confirmed_at,
            'login_methods' => [
                ['provider' => 'email', 'linked' => true],
                ['provider' => 'phone', 'linked' => ! empty($user->phone)],
            ],
        ]);
    }

    public function updatePassword(Request $request): JsonResponse
    {
        $data = $request->validate([
            'current_password' => ['required', 'string'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        $user = $request->user();
        if (! Hash::check($data['current_password'], $user->password)) {
            throw ValidationException::withMessages([
                'current_password' => ['বর্তমান পাসওয়ার্ড সঠিক নয়।'],
            ]);
        }

        $user->password = $data['password'];
        $user->remember_token = Str::random(60);
        $user->save();

        // Sign out other active devices/sessions & revoke API tokens
        if ($request->hasSession()) {
            Auth::logoutOtherDevices($data['password']);
        }
        if (Schema::hasTable('sessions')) {
            $currentSessionId = $request->hasSession() ? $request->session()->getId() : null;
            $q = DB::table('sessions')->where('user_id', $user->id);
            if ($currentSessionId) {
                $q->where('id', '!=', $currentSessionId);
            }
            $q->delete();
        }
        if (Schema::hasTable('personal_access_tokens')) {
            $user->tokens()->delete();
        }

        ActivityLog::create(['user_id' => $user->id, 'action' => 'পাসওয়ার্ড পরিবর্তন করা হয়েছে']);

        return response()->json(['message' => 'পাসওয়ার্ড আপডেট হয়েছে।']);
    }

    public function enable2fa(Request $request): JsonResponse
    {
        $data = $request->validate([
            'password' => ['required', 'string'],
        ]);

        $user = $request->user();
        if (! Hash::check($data['password'], $user->password)) {
            throw ValidationException::withMessages([
                'password' => ['পাসওয়ার্ড সঠিক নয়।'],
            ]);
        }

        $sec = $user->security()->firstOrCreate(['user_id' => $user->id]);
        if ($sec->two_factor_confirmed_at) {
            throw ValidationException::withMessages([
                'two_factor' => ['2FA ইতিমধ্যে সক্রিয় রয়েছে। পুনরায় সেট করতে প্রথমে বর্তমান 2FA বন্ধ করুন।'],
            ]);
        }

        $google2fa = new Google2FA();
        $secret = $google2fa->generateSecretKey();
        $recoveryCodes = collect(range(1, 6))
            ->map(fn () => strtoupper(Str::random(4) . '-' . Str::random(4)))
            ->values()
            ->all();

        $sec->two_factor_secret = $secret;
        $sec->two_factor_recovery_codes = $recoveryCodes;
        $sec->two_factor_confirmed_at = null;
        $sec->save();

        return response()->json([
            'secret' => $secret,
            'otpauth_url' => $google2fa->getQRCodeUrl('TakaKotha', $user->email, $secret),
            'recovery_codes' => $recoveryCodes,
        ]);
    }

    public function confirm2fa(Request $request): JsonResponse
    {
        $data = $request->validate(['code' => ['required', 'string']]);
        $sec = $request->user()->security()->firstOrCreate(['user_id' => $request->user()->id]);

        if (! $sec->two_factor_secret) {
            throw ValidationException::withMessages(['code' => ['প্রথমে 2FA শুরু করুন।']]);
        }

        $google2fa = new Google2FA();
        if (! $google2fa->verifyKey($sec->two_factor_secret, $data['code'])) {
            throw ValidationException::withMessages(['code' => ['৬ সংখ্যার কোড সঠিক নয়।']]);
        }

        $sec->two_factor_confirmed_at = now();
        $sec->save();

