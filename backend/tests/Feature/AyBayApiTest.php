<?php

namespace Tests\Feature;

use App\Domain\AccountProvisioner;
use App\Models\SmsLog;
use App\Models\User;
use App\Models\UserPreference;
use App\Models\UserSecurity;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class AyBayApiTest extends TestCase
{
    use RefreshDatabase;

    private function createUserWithAccount(string $email, string $name = 'Test User'): array
    {
        $user = User::create([
            'name' => $name,
            'email' => $email,
            'password' => 'password123',
            'star_balance' => 10,
        ]);
        UserPreference::create(['user_id' => $user->id]);
        UserSecurity::create(['user_id' => $user->id]);
        $account = app(AccountProvisioner::class)->provision($user, 'Personal', 'personal', 'BDT');

        return [$user, $account];
    }

    public function test_health_endpoint_works(): void
    {
        $this->getJson('/api/v1/health')
            ->assertOk()
            ->assertJson(['status' => 'ok', 'app' => 'TakaKotha']);
    }

    public function test_registration_provisions_default_account_and_categories(): void
    {
        $this->withoutMiddleware(\Illuminate\Foundation\Http\Middleware\ValidateCsrfToken::class)
            ->postJson('/api/v1/auth/register', [
                'name' => 'New User',
                'email' => 'new@example.com',
                'password' => 'password123',
                'password_confirmation' => 'password123',
            ])->assertCreated();

        $user = User::where('email', 'new@example.com')->firstOrFail();
        $account = $user->accounts()->firstOrFail();
        $this->assertGreaterThanOrEqual(8, $account->categories()->count());
        $this->assertEquals(10, $user->star_balance);
    }

    public function test_cross_account_idor_is_blocked(): void
    {
        [$userA, $accountA] = $this->createUserWithAccount('a@example.com', 'User A');
        [$userB, $accountB] = $this->createUserWithAccount('b@example.com', 'User B');

        $this->actingAs($userB)
            ->getJson("/api/v1/accounts/{$accountA->id}/dashboard")
            ->assertForbidden();

        $this->actingAs($userB)
            ->postJson("/api/v1/accounts/{$accountA->id}/transactions", [
                'type' => 'expense',
                'amount' => 100,
                'occurred_at' => now()->toDateString(),
            ])
            ->assertForbidden();

        $this->actingAs($userB)
            ->getJson("/api/v1/accounts/{$accountB->id}/dashboard")
            ->assertOk();
    }

    public function test_wallet_transfer_is_atomic_and_idempotent(): void
    {
        [$user, $account] = $this->createUserWithAccount('w@example.com');

        $w1 = $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/wallets", [
            'name' => 'Cash',
            'type' => 'cash',
            'opening_balance' => 1000,
        ])->assertCreated()->json('data');

        $w2 = $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/wallets", [
            'name' => 'Bank',
            'type' => 'bank',
            'opening_balance' => 500,
        ])->assertCreated()->json('data');

        $idem = 'transfer-test-key-001';

        $this->actingAs($user)
            ->withHeader('Idempotency-Key', $idem)
            ->postJson("/api/v1/accounts/{$account->id}/wallets/transfer", [
                'from_wallet_id' => $w1['id'],
                'to_wallet_id' => $w2['id'],
                'amount' => 250.50,
            ])->assertCreated();

        // Repeating same idempotency key must NOT transfer twice
        $this->actingAs($user)
            ->withHeader('Idempotency-Key', $idem)
            ->postJson("/api/v1/accounts/{$account->id}/wallets/transfer", [
                'from_wallet_id' => $w1['id'],
                'to_wallet_id' => $w2['id'],
                'amount' => 250.50,
            ])->assertCreated();

        $list = $this->actingAs($user)->getJson("/api/v1/accounts/{$account->id}/wallets")->assertOk();
        $this->assertEquals('1500.0000', $list->json('total_balance'));

        $walletsById = collect($list->json('data'))->keyBy('id');
        $this->assertEquals('749.5000', $walletsById[$w1['id']]['current_balance']);
        $this->assertEquals('750.5000', $walletsById[$w2['id']]['current_balance']);
    }

    public function test_pin_is_hashed_and_locks_after_five_failures(): void
    {
        [$user] = $this->createUserWithAccount('pin@example.com');

        $this->actingAs($user)->postJson('/api/v1/pin/setup', [
            'pin' => '4829',
            'pin_confirmation' => '4829',
        ])->assertOk();

        $sec = UserSecurity::where('user_id', $user->id)->firstOrFail();
        $this->assertNotEquals('4829', $sec->pin_hash);
        $this->assertTrue(Hash::check('4829', $sec->pin_hash));

        for ($i = 0; $i < 4; $i++) {
            $this->actingAs($user)->postJson('/api/v1/pin/verify', ['pin' => '0000'])
                ->assertStatus(422);
        }

        $this->actingAs($user)->postJson('/api/v1/pin/verify', ['pin' => '0000'])
            ->assertStatus(429);

        // Even correct PIN is blocked during lockout window
        $this->actingAs($user)->postJson('/api/v1/pin/verify', ['pin' => '4829'])
            ->assertStatus(429);
    }

    public function test_due_settlement_and_sms_log_provider(): void
    {
        [$user, $account] = $this->createUserWithAccount('due@example.com');

        $person = $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/people", [
            'name' => 'Karim',
            'phone' => '01711111111',
        ])->assertCreated()->json('data');

        $due = $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/dues", [
            'person_id' => $person['id'],
            'direction' => 'receivable',
            'amount' => 1000,
            'occurred_at' => now()->toDateString(),
        ])->assertCreated()->json('data');

        $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/dues/{$due['id']}/settle", [
            'amount' => 400,
        ])->assertOk()->assertJsonPath('data.status', 'partial');

        $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/dues/{$due['id']}/remind-sms")
            ->assertOk();

        $this->assertDatabaseHas(SmsLog::class, [
            'account_id' => $account->id,
            'due_record_id' => $due['id'],
            'provider' => 'log',
            'status' => 'logged',
        ]);
    }

    public function test_family_viewer_cannot_mutate_transactions(): void
    {
        [$owner, $account] = $this->createUserWithAccount('owner@example.com');
        [$viewer] = $this->createUserWithAccount('viewer@example.com');

        $token = $this->actingAs($owner)->postJson("/api/v1/accounts/{$account->id}/invitations", [
            'email' => 'viewer@example.com',
            'role' => 'viewer',
        ])->assertCreated()->json('data.token');

        $this->actingAs($viewer)
            ->postJson("/api/v1/invitations/{$token}/accept")
            ->assertOk();

        $this->actingAs($viewer)->getJson("/api/v1/accounts/{$account->id}/dashboard")
            ->assertOk();

        $this->actingAs($viewer)->postJson("/api/v1/accounts/{$account->id}/transactions", [
            'type' => 'expense',
            'amount' => 50,
            'occurred_at' => now()->toDateString(),
        ])->assertForbidden();
    }
}
