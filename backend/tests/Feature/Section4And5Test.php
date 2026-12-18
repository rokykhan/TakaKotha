<?php

namespace Tests\Feature;

use App\Domain\AccountProvisioner;
use App\Integrations\HttpSmsProvider;
use App\Jobs\SendDueSmsReminderJob;
use App\Models\DueRecord;
use App\Models\GeneratedReport;
use App\Models\Note;
use App\Models\Person;
use App\Models\Plan;
use App\Models\SmsLog;
use App\Models\Task;
use App\Models\User;
use App\Models\UserPreference;
use App\Models\UserSecurity;
use App\Models\Wallet;
use App\Models\WalletTransaction;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class Section4And5Test extends TestCase
{
    use RefreshDatabase;

    private function createUserWithAccount(string $email, string $name = 'User'): array
    {
        $user = User::create([
            'name' => $name,
            'email' => $email,
            'password' => 'password123',
            'star_balance' => 10,
        ]);
        UserPreference::create(['user_id' => $user->id]);
        UserSecurity::create(['user_id' => $user->id]);
        $account = app(AccountProvisioner::class)->provision($user, 'Main', 'personal', 'BDT');

        return [$user, $account];
    }

    public function test_password_reset_flow_works_with_valid_token(): void
    {
        [$user] = $this->createUserWithAccount('reset@example.com');
        $token = Password::broker()->createToken($user);

        // Wrong token fails
        $this->postJson('/api/v1/auth/reset-password', [
            'token' => 'bad-token',
            'email' => $user->email,
            'password' => 'newpassword123',
            'password_confirmation' => 'newpassword123',
        ])->assertStatus(422);

        // Valid token resets password
        $this->postJson('/api/v1/auth/reset-password', [
            'token' => $token,
            'email' => $user->email,
            'password' => 'newpassword123',
            'password_confirmation' => 'newpassword123',
        ])->assertOk();

        $this->assertTrue(Hash::check('newpassword123', $user->fresh()->password));
    }

    public function test_account_restore_within_30_days_and_blocked_after_30_days(): void
    {
        [$recentUser] = $this->createUserWithAccount('recent-del@example.com');
        $recentUser->delete();

        $this->postJson('/api/v1/auth/restore-account', [
            'email' => $recentUser->email,
            'password' => 'wrong-password',
        ])->assertStatus(422);

        $this->postJson('/api/v1/auth/restore-account', [
            'email' => $recentUser->email,
            'password' => 'password123',
        ])->assertOk();

        $this->assertNull($recentUser->fresh()->deleted_at);

        // Expired soft-deleted account cannot be restored
        [$expiredUser] = $this->createUserWithAccount('expired-del@example.com');
        $expiredUser->forceFill(['deleted_at' => now()->subDays(31)])->save();

        $this->postJson('/api/v1/auth/restore-account', [
            'email' => $expiredUser->email,
            'password' => 'password123',
        ])->assertStatus(422);

        $this->assertNotNull(User::withTrashed()->find($expiredUser->id)->deleted_at);
    }

    public function test_purge_deleted_accounts_command_deletes_only_expired_accounts(): void
    {
        [$keepUser] = $this->createUserWithAccount('keep@example.com');
        $keepUser->forceFill(['deleted_at' => now()->subDays(10)])->save();

        [$purgeUser] = $this->createUserWithAccount('purge@example.com');
        $purgeUser->forceFill(['deleted_at' => now()->subDays(31)])->save();

        $this->artisan('accounts:purge-deleted', ['--days' => 30])
            ->assertExitCode(0);

        $this->assertNotNull(User::withTrashed()->find($keepUser->id));
        $this->assertNull(User::withTrashed()->find($purgeUser->id));
    }

    public function test_sms_reminder_dispatches_job_and_http_provider_sends_sms(): void
    {
        Queue::fake();
        [$user, $account] = $this->createUserWithAccount('sms-q@example.com');

        $person = Person::create([
            'account_id' => $account->id,
            'name' => 'Salim',
            'phone' => '01711112222',
        ]);
        $due = DueRecord::create([
            'account_id' => $account->id,
            'person_id' => $person->id,
            'direction' => 'receivable',
            'amount' => 500,
            'settled_amount' => 0,
            'currency' => 'BDT',
            'status' => 'open',
            'occurred_at' => now()->toDateString(),
        ]);

        $this->actingAs($user)
            ->postJson("/api/v1/accounts/{$account->id}/dues/{$due->id}/remind-sms")
            ->assertOk()
            ->assertJsonPath('data.status', 'queued');

        Queue::assertPushed(SendDueSmsReminderJob::class);

        // Verify HttpSmsProvider with faked HTTP gateway
        Http::fake([
            'https://sms.example.test/send' => Http::response(['id' => 'msg-123'], 200),
        ]);

        $provider = new HttpSmsProvider(
            url: 'https://sms.example.test/send',
            apiKey: 'secret-token',
            senderId: 'TakaKotha',
        );

        $res = $provider->send('01711112222', 'Reminder message');
        $this->assertTrue($res['ok']);
        $this->assertEquals('sent', $res['status']);
        $this->assertEquals('msg-123', $res['reference']);

        $log = SmsLog::firstOrFail();
        $job = new SendDueSmsReminderJob($log->id);
        $job->handle($provider);
        $this->assertEquals('sent', $log->fresh()->status);
        $this->assertEquals('http', $log->fresh()->provider);
    }

    public function test_plans_hide_mock_paid_tiers_when_billing_disabled(): void
    {
        Plan::create([
            'slug' => 'free',
            'name' => 'Free',
            'name_bn' => 'ফ্রি',
            'price_monthly' => 0,
            'currency' => 'BDT',
            'features' => ['Basic'],
        ]);
        Plan::create([
            'slug' => 'pro',
            'name' => 'Pro',
            'name_bn' => 'প্রো',
            'price_monthly' => 199,
            'currency' => 'BDT',
            'features' => ['Everything'],
        ]);

        config(['features.billing_enabled' => false]);
        $this->getJson('/api/v1/plans')
            ->assertOk()
            ->assertJsonPath('billing_enabled', false)
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.slug', 'free');

        config(['features.billing_enabled' => true]);
        $this->getJson('/api/v1/plans')
            ->assertOk()
            ->assertJsonPath('billing_enabled', true)
            ->assertJsonCount(2, 'data');
    }

    public function test_pdf_template_uses_bundled_bangla_font_without_google_fonts(): void
    {
        $this->assertFileExists(resource_path('fonts/NotoSansBengali-Regular.ttf'));
        $this->assertFileExists(resource_path('fonts/NotoSansBengali-Bold.ttf'));

        $template = file_get_contents(resource_path('views/pdf/report.blade.php'));
        $this->assertIsString($template);
        $this->assertStringNotContainsString('fonts.googleapis.com', $template);
        $this->assertStringContainsString('TakaKotha Bengali', $template);
    }

    public function test_expired_pdf_download_returns_410_and_cleanup_deletes_it(): void
    {
        Storage::fake('local');
        [$user, $account] = $this->createUserWithAccount('pdf-exp@example.com');

        $expiredPath = "generated/{$account->id}/expired.pdf";
        $activePath = "generated/{$account->id}/active.pdf";
        Storage::disk('local')->put($expiredPath, '%PDF-expired');
        Storage::disk('local')->put($activePath, '%PDF-active');

        $expired = GeneratedReport::create([
            'account_id' => $account->id,
            'user_id' => $user->id,
            'type' => 'both',
            'range_type' => 'monthly',
            'date_from' => now()->startOfMonth()->toDateString(),
            'date_to' => now()->toDateString(),
            'file_path' => $expiredPath,
            'status' => 'ready',
            'expires_at' => now()->subHour(),
        ]);

        $active = GeneratedReport::create([
            'account_id' => $account->id,
            'user_id' => $user->id,
            'type' => 'both',
            'range_type' => 'monthly',
            'date_from' => now()->startOfMonth()->toDateString(),
            'date_to' => now()->toDateString(),
            'file_path' => $activePath,
            'status' => 'ready',
            'expires_at' => now()->addHours(12),
        ]);

        $this->actingAs($user)
            ->get("/api/v1/accounts/{$account->id}/reports/{$expired->id}/download")
            ->assertStatus(410);

        $this->artisan('reports:cleanup')->assertExitCode(0);

        $this->assertNull(GeneratedReport::find($expired->id));
        $this->assertFalse(Storage::disk('local')->exists($expiredPath));

        $this->assertNotNull(GeneratedReport::find($active->id));
        $this->assertTrue(Storage::disk('local')->exists($activePath));
    }

    public function test_dues_notes_tasks_and_wallet_history_are_paginated(): void
    {
        [$user, $account] = $this->createUserWithAccount('page@example.com');
        $person = Person::create(['account_id' => $account->id, 'name' => 'Paginated Person']);
        $wallet = Wallet::create([
            'account_id' => $account->id,
            'name' => 'Cash',
            'type' => 'cash',
            'currency' => 'BDT',
            'opening_balance' => 0,
            'current_balance' => 0,
        ]);

        for ($i = 0; $i < 5; $i++) {
            DueRecord::create([
                'account_id' => $account->id,
                'person_id' => $person->id,
                'direction' => 'receivable',
                'amount' => 100,
                'settled_amount' => 0,
                'currency' => 'BDT',
                'status' => 'open',
                'occurred_at' => now()->toDateString(),
            ]);
            Note::create(['account_id' => $account->id, 'title' => "Note {$i}"]);
            Task::create(['account_id' => $account->id, 'title' => "Task {$i}", 'status' => 'ongoing']);
            WalletTransaction::create([
                'account_id' => $account->id,
                'wallet_id' => $wallet->id,
                'direction' => 'in',
                'amount' => 10,
                'currency' => 'BDT',
                'source_type' => 'transaction',
                'occurred_at' => now(),
            ]);
        }

        $this->actingAs($user)
            ->getJson("/api/v1/accounts/{$account->id}/dues?per_page=2&page=2")
            ->assertOk()
            ->assertJsonCount(2, 'dues')
            ->assertJsonPath('meta.total', 5)
            ->assertJsonPath('meta.last_page', 3)
            ->assertJsonPath('meta.current_page', 2);

        $this->actingAs($user)
            ->getJson("/api/v1/accounts/{$account->id}/notes?per_page=2&page=1")
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('meta.total', 5);

        $this->actingAs($user)
            ->getJson("/api/v1/accounts/{$account->id}/tasks?per_page=2&page=1")
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('meta.total', 5);

        $this->actingAs($user)
            ->getJson("/api/v1/accounts/{$account->id}/wallets/history?per_page=2&page=1")
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('meta.total', 5);
    }
}
