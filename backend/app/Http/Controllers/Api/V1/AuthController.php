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

            if (! $valid) {
                throw ValidationException::withMessages([
                    'two_factor_code' => ['২-ধাপ যাচাইকরণ কোড সঠিক নয়।'],
                ]);
            }
        }

        Auth::login($user, true);
        if ($request->hasSession()) {
            $request->session()->regenerate();
            $request->session()->put('pin_verified', ! $security->pin_enabled);
        }

        ActivityLog::create([
            'user_id' => $user->id,
            'action' => 'লগইন সম্পন্ন',
        ]);

        return response()->json(['message' => 'সফলভাবে লগইন হয়েছে।']);
    }

    public function logout(Request $request): JsonResponse
    {
        Auth::guard('web')->logout();
        if ($request->hasSession()) {
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        return response()->json(['message' => 'লগ আউট সম্পন্ন।']);
    }

    public function forgotPassword(Request $request): JsonResponse
    {
        $request->validate(['email' => ['required', 'email']]);
        Password::sendResetLink($request->only('email'));

        return response()->json(['message' => 'রিসেট লিংক পাঠানো হয়েছে।']);
    }

    public function resetPassword(Request $request): JsonResponse
    {
        $data = $request->validate([
            'token' => ['required', 'string'],
            'email' => ['required', 'email'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        $status = Password::reset(
            $data,
            function (User $user, string $password) {
                $user->forceFill([
                    'password' => $password,
                    'remember_token' => Str::random(60),
                ])->save();

                if (Schema::hasTable('personal_access_tokens')) {
                    $user->tokens()->delete();
                }
                if (Schema::hasTable('sessions')) {
                    DB::table('sessions')->where('user_id', $user->id)->delete();
                }

                ActivityLog::create([
                    'user_id' => $user->id,
                    'action' => 'পাসওয়ার্ড রিসেট সম্পন্ন হয়েছে',
                ]);
            }
        );

        if ($status !== Password::PASSWORD_RESET) {
            throw ValidationException::withMessages([
                'email' => ['রিসেট লিংকটি অবৈধ অথবা এর মেয়াদ শেষ হয়ে গেছে।'],
            ]);
        }

        return response()->json(['message' => 'পাসওয়ার্ড সফলভাবে রিসেট হয়েছে। এখন লগইন করুন।']);
    }

    public function restoreAccount(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        $email = strtolower(trim($data['email']));
        $user = User::onlyTrashed()->whereRaw('LOWER(email) = ?', [$email])->first();

        if (! $user || ! Hash::check($data['password'], $user->password)) {
            throw ValidationException::withMessages([
                'email' => ['পুনরুদ্ধারযোগ্য অ্যাকাউন্ট পাওয়া যায়নি অথবা পাসওয়ার্ড সঠিক নয়।'],
            ]);
        }

        if ($user->deleted_at && $user->deleted_at->lte(now()->subDays(30))) {
            throw ValidationException::withMessages([
                'email' => ['৩০ দিনের পুনরুদ্ধার সময়সীমা শেষ হয়ে গেছে।'],
            ]);
        }

        $user->restore();

        ActivityLog::create([
            'user_id' => $user->id,
            'action' => 'সফট-ডিলিটেড অ্যাকাউন্ট পুনরুদ্ধার করা হয়েছে',
        ]);

        return response()->json(['message' => 'আপনার অ্যাকাউন্ট সফলভাবে পুনরুদ্ধার হয়েছে। এখন লগইন করুন।']);
    }

    public function me(Request $request): JsonResponse
    {
        $user = $request->user()->load(['preferences', 'security']);
        $security = $user->security;

        $accounts = $user->accounts()
            ->where('is_archived', false)
            ->with('settings')
            ->get()
            ->map(function ($acc) {
                return [
                    'id' => $acc->id,
                    'owner_id' => $acc->owner_id,
                    'name' => $acc->name,
                    'kind' => $acc->kind,
                    'base_currency' => $acc->base_currency,
                    'is_archived' => $acc->is_archived,
                    'role' => $acc->pivot->role,
                    'settings' => $acc->settings,
                    'created_at' => $acc->created_at?->toISOString(),
                ];
            });

        $pinEnabled = (bool) ($security?->pin_enabled ?? false);
        $pinVerified = ! $pinEnabled || ($request->hasSession() && (bool) $request->session()->get('pin_verified', false));

        return response()->json([
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'phone' => $user->phone,
                'star_balance' => $user->star_balance,
                'pin_enabled' => $pinEnabled,
                'pin_verified' => $pinVerified,
                'two_factor_enabled' => (bool) ($security?->two_factor_confirmed_at),
                'preferences' => $user->preferences ?: [
                    'locale' => 'bn',
                    'numeral_style' => 'bn',
                    'font_family' => 'hind',
                    'theme' => 'light',
                    'timezone' => 'Asia/Dhaka',
                    'privacy_mode' => false,
                ],
                'created_at' => $user->created_at?->toISOString(),
            ],
            'accounts' => $accounts,
        ]);
    }

    public function updatePreferences(Request $request): JsonResponse
    {
        $data = $request->validate([
            'locale' => ['sometimes', 'in:bn,en'],
            'numeral_style' => ['sometimes', 'in:bn,en'],
            'font_family' => ['sometimes', 'in:hind,noto,inter'],
            'theme' => ['sometimes', 'in:light,dark,system'],
            'timezone' => ['sometimes', 'string', 'max:60'],
            'privacy_mode' => ['sometimes', 'boolean'],
        ]);

        $prefs = UserPreference::firstOrCreate(['user_id' => $request->user()->id]);
        $prefs->fill($data)->save();

        return response()->json(['data' => $prefs]);
    }

    public function deleteRequest(Request $request): JsonResponse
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

        ActivityLog::create([
            'user_id' => $user->id,
            'action' => 'অ্যাকাউন্ট সফট-ডিলিট অনুরোধ (৩০ দিন গ্রেস পিরিয়ড)',
        ]);

        Auth::guard('web')->logout();
        $user->delete(); // Soft delete with 30-day recovery window
        if ($request->hasSession()) {
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        return response()->json(['message' => 'অ্যাকাউন্ট মুছে ফেলার অনুরোধ গৃহীত হয়েছে।']);
    }

    public function plans(): JsonResponse
    {
        $billingEnabled = (bool) config('features.billing_enabled', false);
        $plans = Plan::orderBy('price_monthly')->get()->map(function ($p) {
            return [
                'id' => $p->id,
                'slug' => $p->slug,
                'name' => $p->name,
                'name_bn' => $p->name_bn,
                'price_monthly' => (string) $p->price_monthly,
                'currency' => $p->currency,
                'features' => $p->features,
                'is_current' => $p->slug === 'free',
            ];
        });

        return response()->json([
            'billing_enabled' => $billingEnabled,
            'data' => $billingEnabled ? $plans : $plans->where('slug', 'free')->values(),
        ]);
    }
}
