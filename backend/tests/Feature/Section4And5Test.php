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

