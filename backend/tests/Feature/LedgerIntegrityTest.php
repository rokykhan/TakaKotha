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

