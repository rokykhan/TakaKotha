<?php

namespace App\Providers;

use App\Contracts\SmsProviderInterface;
use App\Integrations\HttpSmsProvider;
use App\Integrations\LogSmsProvider;
use App\Models\User;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->singleton(SmsProviderInterface::class, function () {
            $driver = strtolower((string) config('services.sms.driver', 'log'));
            if ($driver === 'http') {
                return new HttpSmsProvider(
                    url: config('services.sms.http.url'),
                    apiKey: config('services.sms.http.api_key'),
                    senderId: (string) config('services.sms.http.sender_id', 'TakaKotha'),
                    method: (string) config('services.sms.http.method', 'POST'),
                    apiKeyHeader: (string) config('services.sms.http.api_key_header', 'Authorization'),
                    timeout: (int) config('services.sms.http.timeout', 15),
                );
            }

            return new LogSmsProvider();
        });
    }

    public function boot(): void
    {
        ResetPassword::createUrlUsing(function (User $user, string $token) {
            $frontend = rtrim((string) config('app.frontend_url', config('app.url')), '/');
            return "{$frontend}/reset-password?token=" . urlencode($token) . '&email=' . urlencode($user->email);
        });

        RateLimiter::for('two-factor-enable', function (Request $request) {
            return Limit::perMinute(5)->by($request->user()?->id ?: $request->ip());
        });

        RateLimiter::for('two-factor-disable', function (Request $request) {
            return Limit::perMinute(5)->by($request->user()?->id ?: $request->ip());
        });

        RateLimiter::for('two-factor-confirm', function (Request $request) {
            return Limit::perMinute(5)->by($request->user()?->id ?: $request->ip());
        });

        RateLimiter::for('sms-reminder', function (Request $request) {
            $userKey = $request->user()?->id ?: $request->ip();
            return Limit::perMinute(3)->by($userKey);
        });
    }
}
