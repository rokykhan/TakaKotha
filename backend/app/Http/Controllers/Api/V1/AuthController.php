<?php

namespace App\Http\Controllers\Api\V1;

use App\Domain\AccountProvisioner;
use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\AppNotification;
use App\Models\Plan;
use App\Models\StarLedger;
use App\Models\User;
use App\Models\UserPreference;
use App\Models\UserSecurity;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use PragmaRX\Google2FA\Google2FA;

class AuthController extends Controller
{
    public function register(Request $request, AccountProvisioner $provisioner): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'max:180', 'unique:users,email'],
            'phone' => ['nullable', 'string', 'max:30', 'unique:users,phone'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        $user = User::create([
            'name' => $data['name'],
            'email' => $data['email'],
            'phone' => $data['phone'] ?? null,
            'password' => $data['password'],
            'star_balance' => 10,
        ]);

        UserPreference::create([
            'user_id' => $user->id,
            'locale' => 'bn',
            'numeral_style' => 'bn',
            'font_family' => 'hind',
            'theme' => 'light',
            'timezone' => 'Asia/Dhaka',
            'privacy_mode' => false,
        ]);

        UserSecurity::create(['user_id' => $user->id]);

        $provisioner->provision($user, 'ব্যক্তিগত হিসাব', 'personal', 'BDT');

        StarLedger::create([
            'user_id' => $user->id,
            'delta' => 10,
            'reason' => 'স্বাগতম বোনাস স্টার',
            'balance_after' => 10,
        ]);

        AppNotification::create([
            'user_id' => $user->id,
            'type' => 'welcome',
            'title' => 'টাকাকথা-তে স্বাগতম!',
            'body' => 'আপনার ব্যক্তিগত অ্যাকাউন্ট তৈরি হয়েছে। প্রথম আয় বা ব্যয় যোগ করে শুরু করুন।',
        ]);

        Auth::login($user);
        if ($request->hasSession()) {
            $request->session()->regenerate();
            $request->session()->put('pin_verified', true);
        }

        return response()->json(['message' => 'অ্যাকাউন্ট তৈরি হয়েছে।'], 201);
    }

    public function login(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
            'two_factor_code' => ['nullable', 'string'],
        ]);

        $user = User::where('email', $data['email'])->first();

        if (! $user || ! Hash::check($data['password'], $user->password)) {
            throw ValidationException::withMessages([
                'email' => ['ইমেইল অথবা পাসওয়ার্ড সঠিক নয়।'],
            ]);
        }

        $security = $user->security()->firstOrCreate(['user_id' => $user->id]);

        if ($security->two_factor_confirmed_at && $security->two_factor_secret) {
            if (empty($data['two_factor_code'])) {
                return response()->json(['two_factor_required' => true], 200);
            }

            $code = trim($data['two_factor_code']);
            $google2fa = new Google2FA();
            $valid = $google2fa->verifyKey($security->two_factor_secret, $code);

            if (! $valid) {
                $codes = $security->two_factor_recovery_codes ?? [];
                $idx = array_search($code, $codes, true);
                if ($idx !== false) {
                    unset($codes[$idx]);
                    $security->two_factor_recovery_codes = array_values($codes);
                    $security->save();
                    $valid = true;
                }
            }

