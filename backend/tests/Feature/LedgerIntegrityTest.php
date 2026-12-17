<?php

namespace Tests\Feature;

use App\Domain\AccountProvisioner;
use App\Models\DueRecord;
use App\Models\SavingsGoal;
use App\Models\User;
use App\Models\UserPreference;
use App\Models\UserSecurity;
use App\Models\Wallet;
use App\Models\WalletTransaction;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class LedgerIntegrityTest extends TestCase
{
    use RefreshDatabase;

    private function createUserWithAccount(string $email, string $currency = 'BDT'): array
    {
        $user = User::create([
            'name' => 'Ledger User',
            'email' => $email,
            'password' => 'password123',
            'star_balance' => 10,
        ]);
        UserPreference::create(['user_id' => $user->id]);
        UserSecurity::create(['user_id' => $user->id]);
        $account = app(AccountProvisioner::class)->provision($user, 'Main', 'personal', $currency);

        return [$user, $account];
    }

    public function test_editing_transaction_keeps_wallet_history_and_carryover_in_sync(): void
    {
        [$user, $account] = $this->createUserWithAccount('edit-sync@example.com');
        $account->settings()->update(['carryover_mode' => 'wallet_balances']);

        $w1 = Wallet::create([
            'account_id' => $account->id,
            'name' => 'Cash',
            'type' => 'cash',
            'currency' => 'BDT',
            'opening_balance' => 1000,
            'current_balance' => 1000,
        ]);
        $w2 = Wallet::create([
            'account_id' => $account->id,
            'name' => 'Bank',
            'type' => 'bank',
            'currency' => 'BDT',
            'opening_balance' => 500,
            'current_balance' => 500,
        ]);

        $prevMonth = Carbon::now()->subMonth()->format('Y-m-10');
        $currMonth = Carbon::now()->format('Y-m');

        $tx = $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/transactions", [
            'type' => 'expense',
            'amount' => 200,
            'wallet_id' => $w1->id,
            'description' => 'Old',
            'occurred_at' => $prevMonth,
        ])->assertCreated()->json('data');

        // Edit amount, type, and wallet
        $this->actingAs($user)->putJson("/api/v1/accounts/{$account->id}/transactions/{$tx['id']}", [
            'type' => 'income',
            'amount' => 350,
            'wallet_id' => $w2->id,
            'description' => 'Updated',
            'occurred_at' => $prevMonth,
        ])->assertOk();

        $this->assertEquals('1000.0000', $w1->fresh()->current_balance);
        $this->assertEquals('850.0000', $w2->fresh()->current_balance);

        // Wallet transaction history must reflect ONLY the updated entry on w2
        $history = WalletTransaction::where('account_id', $account->id)
            ->where('source_type', 'transaction')
            ->where('source_id', $tx['id'])
            ->get();

        $this->assertCount(1, $history);
        $this->assertEquals($w2->id, $history[0]->wallet_id);
        $this->assertEquals('in', $history[0]->direction);
        $this->assertEquals('350.0000', $history[0]->amount);
        $this->assertEquals('Updated', $history[0]->note);

        // Carryover for current month must match actual wallet sum (1000 + 850 = 1850)
        $dash = $this->actingAs($user)
            ->getJson("/api/v1/accounts/{$account->id}/dashboard?month={$currMonth}")
            ->assertOk();

        $this->assertEquals('1850.0000', $dash->json('opening_balance'));
    }

    public function test_deleting_transaction_removes_wallet_history_and_restores_balance(): void
    {
        [$user, $account] = $this->createUserWithAccount('del-tx@example.com');
        $wallet = Wallet::create([
            'account_id' => $account->id,
            'name' => 'Cash',
            'type' => 'cash',
            'currency' => 'BDT',
            'opening_balance' => 1000,
            'current_balance' => 1000,
        ]);

        $tx = $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/transactions", [
            'type' => 'expense',
            'amount' => 300,
            'wallet_id' => $wallet->id,
            'occurred_at' => now()->toDateString(),
        ])->assertCreated()->json('data');

        $this->actingAs($user)
            ->deleteJson("/api/v1/accounts/{$account->id}/transactions/{$tx['id']}")
            ->assertNoContent();

        $this->assertEquals('1000.0000', $wallet->fresh()->current_balance);
        $this->assertEquals(
            0,
            WalletTransaction::where('account_id', $account->id)
                ->where('source_type', 'transaction')
                ->where('source_id', $tx['id'])
                ->count()
        );
    }

    public function test_deleting_wallet_with_balance_or_linked_records_is_blocked(): void
    {
        [$user, $account] = $this->createUserWithAccount('del-wallet@example.com');

        $nonZero = Wallet::create([
            'account_id' => $account->id,
            'name' => 'Funded',
            'type' => 'cash',
            'currency' => 'BDT',
            'opening_balance' => 500,
            'current_balance' => 500,
        ]);

        $this->actingAs($user)
            ->deleteJson("/api/v1/accounts/{$account->id}/wallets/{$nonZero->id}")
            ->assertStatus(422);

        $this->assertNotNull(Wallet::find($nonZero->id));

        // Empty wallet with linked history also cannot be deleted
        $used = Wallet::create([
            'account_id' => $account->id,
            'name' => 'Used',
            'type' => 'cash',
            'currency' => 'BDT',
            'opening_balance' => 100,
            'current_balance' => 100,
        ]);
        $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/transactions", [
            'type' => 'expense',
            'amount' => 100,
            'wallet_id' => $used->id,
            'occurred_at' => now()->toDateString(),
        ])->assertCreated();

        $this->assertEquals('0.0000', $used->fresh()->current_balance);
        $this->actingAs($user)
            ->deleteJson("/api/v1/accounts/{$account->id}/wallets/{$used->id}")
            ->assertStatus(422);

        // Fresh empty wallet with no links can be deleted
        $empty = Wallet::create([
            'account_id' => $account->id,
            'name' => 'Empty',
            'type' => 'other',
            'currency' => 'BDT',
            'opening_balance' => 0,
            'current_balance' => 0,
        ]);
        $this->actingAs($user)
            ->deleteJson("/api/v1/accounts/{$account->id}/wallets/{$empty->id}")
            ->assertNoContent();
    }

    public function test_deleting_settled_due_reverses_wallet_balance_and_history(): void
    {
        [$user, $account] = $this->createUserWithAccount('del-due@example.com');
        $wallet = Wallet::create([
            'account_id' => $account->id,
            'name' => 'Cash',
            'type' => 'cash',
            'currency' => 'BDT',
            'opening_balance' => 1000,
            'current_balance' => 1000,
        ]);

        $person = $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/people", [
            'name' => 'Rahim',
        ])->assertCreated()->json('data');

        $due = $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/dues", [
            'person_id' => $person['id'],
            'direction' => 'receivable',
            'amount' => 500,
            'occurred_at' => now()->toDateString(),
        ])->assertCreated()->json('data');

        $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/dues/{$due['id']}/settle", [
            'amount' => 400,
            'wallet_id' => $wallet->id,
        ])->assertOk();

        $this->assertEquals('1400.0000', $wallet->fresh()->current_balance);

        $this->actingAs($user)
            ->deleteJson("/api/v1/accounts/{$account->id}/dues/{$due['id']}")
            ->assertNoContent();

        $this->assertEquals('1000.0000', $wallet->fresh()->current_balance);
        $this->assertEquals(
            0,
            WalletTransaction::where('account_id', $account->id)
                ->where('source_type', 'due_settlement')
                ->where('source_id', $due['id'])
                ->count()
        );
    }

    public function test_deleting_savings_goal_with_contributions_reverses_wallet_balance(): void
    {
        [$user, $account] = $this->createUserWithAccount('del-sav@example.com');
        $wallet = Wallet::create([
            'account_id' => $account->id,
            'name' => 'Bank',
            'type' => 'bank',
            'currency' => 'BDT',
            'opening_balance' => 2000,
            'current_balance' => 2000,
        ]);

        $goal = $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/savings", [
            'name' => 'Emergency',
            'target_amount' => 5000,
        ])->assertCreated()->json('data');

        $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/savings/{$goal['id']}/contributions", [
            'type' => 'deposit',
            'amount' => 800,
            'wallet_id' => $wallet->id,
        ])->assertOk();

        $this->assertEquals('1200.0000', $wallet->fresh()->current_balance);

        $this->actingAs($user)
            ->deleteJson("/api/v1/accounts/{$account->id}/savings/{$goal['id']}")
            ->assertNoContent();

        $this->assertEquals('2000.0000', $wallet->fresh()->current_balance);
        $this->assertEquals(
            0,
            WalletTransaction::where('account_id', $account->id)
                ->where('source_type', 'savings')
                ->where('source_id', $goal['id'])
                ->count()
        );
    }

    public function test_savings_withdrawal_below_zero_is_blocked(): void
    {
        [$user, $account] = $this->createUserWithAccount('sav-neg@example.com');

        $goal = $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/savings", [
            'name' => 'Travel',
            'target_amount' => 1000,
        ])->assertCreated()->json('data');

