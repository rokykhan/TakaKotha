<?php

namespace Tests\Feature;

use App\Domain\AccountProvisioner;
use App\Integrations\HttpSmsProvider;
use App\Jobs\SendDueSmsReminderJob;
use App\Models\Account;
use App\Models\DueRecord;
use App\Models\Person;
use App\Models\SmsLog;
use App\Models\User;
use App\Models\UserPreference;
use App\Models\UserSecurity;
use App\Models\Wallet;
use App\Notifications\FamilyInvitationNotification;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Queue;
use RuntimeException;
use Tests\TestCase;

class IssueReportFixesTest extends TestCase
{
    use RefreshDatabase;

    private function createUserWithAccount(string $email, string $name = 'User', string $currency = 'BDT'): array
    {
        $user = User::create([
            'name' => $name,
            'email' => $email,
            'password' => 'password123',
            'star_balance' => 10,
        ]);
        UserPreference::create(['user_id' => $user->id]);
        UserSecurity::create(['user_id' => $user->id]);
        $account = app(AccountProvisioner::class)->provision($user, 'Main', 'personal', $currency);

        return [$user, $account];
    }

    public function test_member_role_can_be_changed_and_member_removed_while_owner_protected(): void
    {
        [$owner, $account] = $this->createUserWithAccount('m-owner@example.com', 'Owner');
        [$admin] = $this->createUserWithAccount('m-admin@example.com', 'Admin');
        [$member] = $this->createUserWithAccount('m-user@example.com', 'Member');

        $account->members()->attach($admin->id, ['role' => 'admin']);
        $account->members()->attach($member->id, ['role' => 'viewer']);

        // Owner promotes viewer to editor
        $this->actingAs($owner)
            ->putJson("/api/v1/accounts/{$account->id}/members/{$member->id}", ['role' => 'editor'])
            ->assertOk()
            ->assertJsonPath('data.role', 'editor');

        // Admin cannot change owner or other admin or promote to admin
        $this->actingAs($admin)
            ->putJson("/api/v1/accounts/{$account->id}/members/{$owner->id}", ['role' => 'viewer'])
            ->assertStatus(422);

        $this->actingAs($admin)
            ->putJson("/api/v1/accounts/{$account->id}/members/{$member->id}", ['role' => 'admin'])
            ->assertForbidden();

        // Owner cannot be removed
        $this->actingAs($admin)
            ->deleteJson("/api/v1/accounts/{$account->id}/members/{$owner->id}")
            ->assertStatus(422);

        // Admin can remove non-admin member
        $this->actingAs($admin)
            ->deleteJson("/api/v1/accounts/{$account->id}/members/{$member->id}")
            ->assertNoContent();

        $this->assertFalse($account->members()->where('users.id', $member->id)->exists());

        // Non-owner can leave voluntarily
        $this->actingAs($admin)
            ->deleteJson("/api/v1/accounts/{$account->id}/members/{$admin->id}")
            ->assertNoContent();

        $this->assertFalse($account->members()->where('users.id', $admin->id)->exists());
    }

    public function test_sms_job_dispatches_after_commit_and_retries_on_failure(): void
    {
        Queue::fake();
        [$user, $account] = $this->createUserWithAccount('sms-ac@example.com');
        $person = Person::create(['account_id' => $account->id, 'name' => 'Test', 'phone' => '01700000000']);
        $due = DueRecord::create([
            'account_id' => $account->id,
            'person_id' => $person->id,
            'direction' => 'receivable',
            'amount' => 100,
            'settled_amount' => 0,
            'currency' => 'BDT',
            'status' => 'open',
            'occurred_at' => now()->toDateString(),
        ]);

        $this->actingAs($user)
            ->postJson("/api/v1/accounts/{$account->id}/dues/{$due->id}/remind-sms")
            ->assertOk();

        Queue::assertPushed(SendDueSmsReminderJob::class, function (SendDueSmsReminderJob $job) {
            return $job->afterCommit === true && $job->tries === 3;
        });

        // Failed HTTP SMS must throw so the queue retries, and failed() marks status failed
        Http::fake(['https://sms.fail.test/send' => Http::response(['error' => 'down'], 503)]);
        $provider = new HttpSmsProvider(url: 'https://sms.fail.test/send', apiKey: 'key');
        $log = SmsLog::firstOrFail();
        $job = new SendDueSmsReminderJob($log->id);

        try {
            $job->handle($provider);
            $this->fail('Expected RuntimeException on SMS failure so queue retries.');
        } catch (RuntimeException) {
            $this->assertEquals('queued', $log->fresh()->status);
        }

        $job->failed(new RuntimeException('exhausted'));
        $this->assertEquals('failed', $log->fresh()->status);
    }

    public function test_people_endpoint_supports_search(): void
    {
        [$user, $account] = $this->createUserWithAccount('people-q@example.com');
        Person::create(['account_id' => $account->id, 'name' => 'Karim Ahmed', 'phone' => '01711000001']);
        Person::create(['account_id' => $account->id, 'name' => 'Rahim Mia', 'phone' => '01822000002']);

        $this->actingAs($user)
            ->getJson("/api/v1/accounts/{$account->id}/people?q=Karim")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.name', 'Karim Ahmed');

        $this->actingAs($user)
            ->getJson("/api/v1/accounts/{$account->id}/people?q=01822")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.name', 'Rahim Mia');
    }

    public function test_foreign_currency_transaction_requires_exchange_rate(): void
    {
        [$user, $account] = $this->createUserWithAccount('fx-req@example.com', 'User', 'BDT');

        $this->actingAs($user)
            ->postJson("/api/v1/accounts/{$account->id}/transactions", [
                'type' => 'expense',
                'amount' => 100,
                'currency' => 'USD',
                'occurred_at' => now()->toDateString(),
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['exchange_rate']);
    }

    public function test_wallet_can_be_archived_and_unarchived(): void
    {
        [$user, $account] = $this->createUserWithAccount('arch-w@example.com');
        $wallet = Wallet::create([
            'account_id' => $account->id,
            'name' => 'Legacy Bank',
            'type' => 'bank',
            'currency' => 'BDT',
            'opening_balance' => 500,
            'current_balance' => 500,
        ]);

        // Cannot delete because of balance
        $this->actingAs($user)
            ->deleteJson("/api/v1/accounts/{$account->id}/wallets/{$wallet->id}")
            ->assertStatus(422);

        // Can archive instead
        $this->actingAs($user)
            ->patchJson("/api/v1/accounts/{$account->id}/wallets/{$wallet->id}/archive", ['is_archived' => true])
            ->assertOk()
            ->assertJsonPath('data.is_archived', true);

        // Hidden from default list, visible with include_archived=1
        $this->actingAs($user)
            ->getJson("/api/v1/accounts/{$account->id}/wallets")
            ->assertOk()
            ->assertJsonCount(0, 'data');

        $this->actingAs($user)
            ->getJson("/api/v1/accounts/{$account->id}/wallets?include_archived=1")
            ->assertOk()
            ->assertJsonCount(1, 'data');

        // Can unarchive
        $this->actingAs($user)
            ->patchJson("/api/v1/accounts/{$account->id}/wallets/{$wallet->id}/archive", ['is_archived' => false])
            ->assertOk()
            ->assertJsonPath('data.is_archived', false);
    }

    public function test_wallet_balances_carryover_closing_matches_next_month_opening(): void
    {
        [$user, $account] = $this->createUserWithAccount('carry-match@example.com');
        $account->settings()->update(['carryover_mode' => 'wallet_balances']);

        $wallet = Wallet::create([
            'account_id' => $account->id,
            'name' => 'Cash',
            'type' => 'cash',
            'currency' => 'BDT',
            'opening_balance' => 1000,
            'current_balance' => 1000,
        ]);

        $month = Carbon::now()->format('Y-m');
        $nextMonth = Carbon::now()->addMonth()->format('Y-m');

        $person = Person::create(['account_id' => $account->id, 'name' => 'P']);
        $due = DueRecord::create([
            'account_id' => $account->id,
            'person_id' => $person->id,
            'direction' => 'receivable',
            'amount' => 400,
            'settled_amount' => 0,
            'currency' => 'BDT',
            'status' => 'open',
            'occurred_at' => now()->toDateString(),
        ]);

        // Settle due into wallet (+400, not an income transaction)
        $this->actingAs($user)
            ->postJson("/api/v1/accounts/{$account->id}/dues/{$due->id}/settle", [
                'amount' => 400,
                'wallet_id' => $wallet->id,
            ])->assertOk();

        $thisMonthDash = $this->actingAs($user)
            ->getJson("/api/v1/accounts/{$account->id}/dashboard?month={$month}")
            ->assertOk();

        $nextMonthDash = $this->actingAs($user)
            ->getJson("/api/v1/accounts/{$account->id}/dashboard?month={$nextMonth}")
            ->assertOk();

        $this->assertEquals('1400.0000', $thisMonthDash->json('closing_balance'));
        $this->assertEquals('400.0000', $thisMonthDash->json('period_adjustments'));
        $this->assertEquals($thisMonthDash->json('closing_balance'), $nextMonthDash->json('opening_balance'));
    }

    public function test_invitation_emails_non_users_and_hides_token_from_unverified_users(): void
    {
        Notification::fake();
        [$owner, $account] = $this->createUserWithAccount('invm-owner@example.com', 'Owner');
        [$unverified] = $this->createUserWithAccount('unverified@example.com', 'Unverified');

        // Invite non-user
        $this->actingAs($owner)
            ->postJson("/api/v1/accounts/{$account->id}/invitations", [
                'email' => 'outsider@example.com',
                'role' => 'viewer',
            ])->assertCreated();

        Notification::assertSentOnDemand(FamilyInvitationNotification::class);

        // Invite unverified existing user: token must NOT be exposed in GET /invitations
        $this->actingAs($owner)
            ->postJson("/api/v1/accounts/{$account->id}/invitations", [
                'email' => $unverified->email,
                'role' => 'viewer',
            ])->assertCreated();

        $this->actingAs($unverified)
            ->getJson('/api/v1/invitations')
            ->assertOk()
            ->assertJsonPath('data.0.token', null)
            ->assertJsonPath('data.0.requires_email_verification', true);
    }

    public function test_purging_deleted_owner_transfers_shared_account_instead_of_deleting_it(): void
    {
        [$owner, $sharedAccount] = $this->createUserWithAccount('purge-owner@example.com', 'Owner');
        [$admin] = $this->createUserWithAccount('surviving-admin@example.com', 'Admin');
        $sharedAccount->members()->attach($admin->id, ['role' => 'admin']);

        $owner->forceFill(['deleted_at' => now()->subDays(31)])->save();

        $this->artisan('accounts:purge-deleted', ['--days' => 30])->assertExitCode(0);

        $this->assertNull(User::withTrashed()->find($owner->id));
        $survived = Account::find($sharedAccount->id);
        $this->assertNotNull($survived);
        $this->assertEquals($admin->id, $survived->owner_id);
        $this->assertEquals(
            'owner',
            $survived->members()->where('users.id', $admin->id)->firstOrFail()->pivot->role
        );
    }

    public function test_password_change_rotates_remember_token(): void
    {
        [$user] = $this->createUserWithAccount('pw-rot@example.com');
        $user->forceFill(['remember_token' => 'old-token-123'])->save();

        $this->actingAs($user)
            ->putJson('/api/v1/security/password', [
                'current_password' => 'password123',
                'password' => 'newpassword456',
                'password_confirmation' => 'newpassword456',
            ])->assertOk();

        $this->assertNotEquals('old-token-123', $user->fresh()->remember_token);
    }

    public function test_phpunit_xml_does_not_force_db_host(): void
    {
        $xml = file_get_contents(base_path('phpunit.xml'));
        $this->assertIsString($xml);
        $this->assertStringNotContainsString('name="DB_HOST" value="db" force="true"', $xml);
    }
}
