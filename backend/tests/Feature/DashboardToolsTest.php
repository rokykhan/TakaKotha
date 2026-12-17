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

        $tx1 = $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/transactions", [
            'type' => 'expense',
            'amount' => 100,
            'wallet_id' => $wallet->id,
            'occurred_at' => now()->toDateString(),
        ])->assertCreated()->json('data');

        $tx2 = $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/transactions", [
            'type' => 'income',
            'amount' => 300,
            'wallet_id' => $wallet->id,
            'occurred_at' => now()->toDateString(),
        ])->assertCreated()->json('data');

        $this->assertEquals('1200.0000', $wallet->fresh()->current_balance);

        $this->actingAs($user)
            ->postJson("/api/v1/accounts/{$account->id}/transactions/bulk-delete", [
                'ids' => [$tx1['id'], $tx2['id']],
            ])
            ->assertOk()
            ->assertJsonPath('deleted_count', 2);

        $this->assertEquals('1000.0000', $wallet->fresh()->current_balance);
    }

    public function test_analytics_returns_category_breakdown_and_daily_totals(): void
    {
        [$user, $account] = $this->createUserWithAccount('analytics@example.com');
        $cat = Category::where('account_id', $account->id)->where('type', 'expense')->firstOrFail();
        $month = now()->format('Y-m');
        $day = now()->format('Y-m-d');

        $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/transactions", [
            'type' => 'expense',
            'amount' => 150,
            'category_id' => $cat->id,
            'occurred_at' => $day,
        ])->assertCreated();

        $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/transactions", [
            'type' => 'income',
            'amount' => 500,
            'occurred_at' => $day,
        ])->assertCreated();

        $res = $this->actingAs($user)
            ->getJson("/api/v1/accounts/{$account->id}/transactions/analytics?month={$month}")
            ->assertOk();

        $this->assertEquals('500.0000', $res->json('total_income'));
        $this->assertEquals('150.0000', $res->json('total_expense'));
        $this->assertCount(2, $res->json('category_breakdown'));
        $this->assertCount(1, $res->json('daily_totals'));
        $this->assertEquals('350.0000', $res->json('daily_totals.0.net'));
    }

    public function test_recurring_transactions_crud_run_now_and_scheduled_command(): void
    {
        [$user, $account] = $this->createUserWithAccount('rec@example.com');
        $wallet = Wallet::create([
            'account_id' => $account->id,
            'name' => 'Bank',
            'type' => 'bank',
            'currency' => 'BDT',
            'opening_balance' => 1000,
            'current_balance' => 1000,
        ]);

        $today = now('Asia/Dhaka')->toDateString();

        $rule = $this->actingAs($user)
            ->postJson("/api/v1/accounts/{$account->id}/recurring", [
                'type' => 'expense',
                'amount' => 200,
                'wallet_id' => $wallet->id,
                'description' => 'Internet Bill',
                'frequency' => 'monthly',
                'next_run_date' => $today,
            ])
            ->assertCreated()
            ->json('data');

        // Run via scheduled command
        $this->artisan('recurring:process', ['--date' => $today])
            ->assertExitCode(0);

        $this->assertEquals('800.0000', $wallet->fresh()->current_balance);
        $this->assertNotEquals($today, RecurringTransaction::findOrFail($rule['id'])->next_run_date->toDateString());

        // Run manually via run-now
        $this->actingAs($user)
            ->postJson("/api/v1/accounts/{$account->id}/recurring/{$rule['id']}/run-now")
            ->assertCreated();

        $this->assertEquals('600.0000', $wallet->fresh()->current_balance);

        // Toggle off & delete
        $this->actingAs($user)
            ->patchJson("/api/v1/accounts/{$account->id}/recurring/{$rule['id']}/toggle")
            ->assertOk()
            ->assertJsonPath('data.is_active', false);

        $this->actingAs($user)
            ->deleteJson("/api/v1/accounts/{$account->id}/recurring/{$rule['id']}")
            ->assertNoContent();
    }

    public function test_both_type_category_and_percent_recurring_budget(): void
    {
        [$user, $account] = $this->createUserWithAccount('bud-pct@example.com');

        // 'both' category type is allowed
        $cat = $this->actingAs($user)
            ->postJson("/api/v1/accounts/{$account->id}/categories", [
                'name' => 'General',
                'name_bn' => 'সাধারণ',
                'type' => 'both',
                'icon' => '📦',
            ])
            ->assertCreated()
            ->assertJsonPath('data.type', 'both')
            ->json('data');

        $thisMonth = now()->format('Y-m');
        $nextMonth = now()->addMonth()->format('Y-m');

        // Add income in next month to test percentage budget calculation
        $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/transactions", [
            'type' => 'income',
            'amount' => 1000,
            'occurred_at' => now()->addMonth()->startOfMonth()->toDateString(),
        ])->assertCreated();

        // Create recurring 20% budget in this month
        $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/budgets", [
            'category_id' => $cat['id'],
            'year_month' => $thisMonth,
            'limit_mode' => 'percent',
            'percent_of_income' => 20,
            'is_recurring' => true,
            'color' => '#22c55e',
        ])->assertCreated();

        // Next month should inherit the recurring budget and compute 20% of 1000 = 200
        $res = $this->actingAs($user)
            ->getJson("/api/v1/accounts/{$account->id}/budgets?month={$nextMonth}")
            ->assertOk();

        $this->assertCount(1, $res->json('data'));
        $this->assertEquals('200.0000', $res->json('data.0.limit_amount'));
        $this->assertTrue($res->json('data.0.is_recurring'));
        $this->assertEquals('#22c55e', $res->json('data.0.color'));
    }
}
