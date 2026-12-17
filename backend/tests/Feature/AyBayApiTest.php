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

