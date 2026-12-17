<?php

namespace Tests\Feature;

use App\Domain\AccountProvisioner;
use App\Models\Category;
use App\Models\RecurringTransaction;
use App\Models\Transaction;
use App\Models\User;
use App\Models\UserPreference;
use App\Models\UserSecurity;
use App\Models\Wallet;
use App\Models\WalletTransaction;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DashboardToolsTest extends TestCase
{
    use RefreshDatabase;

    private function createUserWithAccount(string $email): array
    {
        $user = User::create([
            'name' => 'Tool User',
            'email' => $email,
            'password' => 'password123',
            'star_balance' => 10,
        ]);
        UserPreference::create(['user_id' => $user->id]);
        UserSecurity::create(['user_id' => $user->id]);
        $account = app(AccountProvisioner::class)->provision($user, 'Main', 'personal', 'BDT');

        return [$user, $account];
    }

    public function test_category_crud_and_cross_account_isolation(): void
    {
        [$userA, $accountA] = $this->createUserWithAccount('cat-a@example.com');
        [$userB, $accountB] = $this->createUserWithAccount('cat-b@example.com');

        $cat = $this->actingAs($userA)
            ->postJson("/api/v1/accounts/{$accountA->id}/categories", [
                'name' => 'Fuel',
                'name_bn' => 'জ্বালানি',
                'type' => 'expense',
                'color' => '#f97316',
            ])
            ->assertCreated()
            ->json('data');

        $this->actingAs($userA)
            ->putJson("/api/v1/accounts/{$accountA->id}/categories/{$cat['id']}", [
                'name' => 'Transport Fuel',
                'name_bn' => 'যাতায়াত জ্বালানি',
                'type' => 'expense',
                'color' => '#eab308',
            ])
            ->assertOk()
            ->assertJsonPath('data.name', 'Transport Fuel');

        // User B cannot modify or delete Account A's category via Account B route
        $this->actingAs($userB)
            ->deleteJson("/api/v1/accounts/{$accountB->id}/categories/{$cat['id']}")
            ->assertStatus(404);

        $this->actingAs($userA)
            ->deleteJson("/api/v1/accounts/{$accountA->id}/categories/{$cat['id']}")
            ->assertNoContent();

        $this->assertNull(Category::find($cat['id']));
    }

    public function test_trash_restore_and_force_delete_keep_wallet_in_sync(): void
    {
        [$user, $account] = $this->createUserWithAccount('trash@example.com');
        $wallet = Wallet::create([
            'account_id' => $account->id,
            'name' => 'Cash',
            'type' => 'cash',
            'currency' => 'BDT',
            'opening_balance' => 1000,
            'current_balance' => 1000,
        ]);

        $tx = $this->actingAs($user)
            ->postJson("/api/v1/accounts/{$account->id}/transactions", [
                'type' => 'expense',
                'amount' => 250,
                'wallet_id' => $wallet->id,
                'description' => 'Dinner',
                'occurred_at' => now()->toDateString(),
            ])
            ->assertCreated()
            ->json('data');

        $this->assertEquals('750.0000', $wallet->fresh()->current_balance);

        // Move to trash
        $this->actingAs($user)
            ->deleteJson("/api/v1/accounts/{$account->id}/transactions/{$tx['id']}")
            ->assertNoContent();

        $this->assertEquals('1000.0000', $wallet->fresh()->current_balance);

        $this->actingAs($user)
            ->getJson("/api/v1/accounts/{$account->id}/transactions/trash")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $tx['id']);

        // Restore re-applies wallet delta & history
        $this->actingAs($user)
            ->postJson("/api/v1/accounts/{$account->id}/transactions/{$tx['id']}/restore")
            ->assertOk();

        $this->assertEquals('750.0000', $wallet->fresh()->current_balance);
        $this->assertEquals(
            1,
            WalletTransaction::where('account_id', $account->id)
                ->where('source_type', 'transaction')
                ->where('source_id', $tx['id'])
                ->count()
        );

        // Delete again then permanently purge
        $this->actingAs($user)
            ->deleteJson("/api/v1/accounts/{$account->id}/transactions/{$tx['id']}")
            ->assertNoContent();

        $this->actingAs($user)
            ->deleteJson("/api/v1/accounts/{$account->id}/transactions/{$tx['id']}/force")
            ->assertNoContent();

        $this->assertNull(Transaction::withTrashed()->find($tx['id']));
        $this->assertEquals('1000.0000', $wallet->fresh()->current_balance);
    }

    public function test_bulk_delete_reverses_wallet_balances(): void
    {
        [$user, $account] = $this->createUserWithAccount('bulk@example.com');
        $wallet = Wallet::create([
            'account_id' => $account->id,
            'name' => 'Cash',
            'type' => 'cash',
            'currency' => 'BDT',
            'opening_balance' => 1000,
            'current_balance' => 1000,
        ]);

