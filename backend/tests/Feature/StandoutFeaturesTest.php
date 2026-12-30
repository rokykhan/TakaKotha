<?php

namespace Tests\Feature;

use App\Domain\AccountProvisioner;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class StandoutFeaturesTest extends TestCase
{
    use RefreshDatabase;

    private function makeAccount(string $email): array
    {
        $user = User::create(['name' => 'T', 'email' => $email, 'password' => 'password123']);
        $account = app(AccountProvisioner::class)->provision($user, 'দোকান', 'business', 'BDT');

        return [$user, $account, "/api/v1/accounts/{$account->id}"];
    }

    private function makeDue(User $user, string $base, string $name, int $amount, string $direction = 'receivable'): array
    {
        $person = $this->actingAs($user)->postJson("{$base}/people", ['name' => $name])->assertCreated()->json('data');
        $this->actingAs($user)->postJson("{$base}/dues", [
            'person_id' => $person['id'], 'direction' => $direction, 'amount' => $amount,
            'note' => 'private note', 'occurred_at' => now('Asia/Dhaka')->toDateString(),
        ])->assertCreated();

        return $person;
    }

    public function test_shared_link_shows_only_that_person_and_records_a_reply(): void
    {
        [$user, , $base] = $this->makeAccount('a@example.com');
        $karim = $this->makeDue($user, $base, 'Karim', 500);
        $this->makeDue($user, $base, 'Rahim', 900);

        $token = $this->actingAs($user)->postJson("{$base}/people/{$karim['id']}/share-link")->assertCreated()->json('token');
        $this->app['auth']->forgetGuards();

        $view = $this->postJson('/api/v1/shared-dues/view', ['token' => $token])
            ->assertOk()
            ->assertJsonPath('you_pay', '500.0000')
            ->assertJsonCount(1, 'entries');
        $this->assertStringNotContainsString('private note', $view->getContent());
        $this->assertStringNotContainsString('Rahim', $view->getContent());

        $this->postJson('/api/v1/shared-dues/respond', [
            'token' => $token, 'response' => 'disputed', 'note' => '৪০০ হবে', 'fingerprint' => $view->json('fingerprint'),
        ])->assertOk();

        $this->actingAs($user)->getJson("{$base}/people/{$karim['id']}/share-link")
            ->assertJsonPath('data.response', 'disputed')
            ->assertJsonPath('data.response_outdated', false);
        $this->assertDatabaseHas('notifications', ['user_id' => $user->id, 'type' => 'due_response']);
    }

    public function test_reply_is_refused_after_the_figures_change_and_link_can_be_revoked(): void
    {
        [$user, , $base] = $this->makeAccount('a@example.com');
        $karim = $this->makeDue($user, $base, 'Karim', 500);
        $token = $this->actingAs($user)->postJson("{$base}/people/{$karim['id']}/share-link")->json('token');
        $old = $this->postJson('/api/v1/shared-dues/view', ['token' => $token])->json('fingerprint');

        $this->actingAs($user)->postJson("{$base}/dues", [
            'person_id' => $karim['id'], 'direction' => 'receivable', 'amount' => 100, 'occurred_at' => now()->toDateString(),
        ])->assertCreated();
        $this->postJson('/api/v1/shared-dues/respond', ['token' => $token, 'response' => 'confirmed', 'fingerprint' => $old])
            ->assertStatus(409);

        $this->actingAs($user)->deleteJson("{$base}/people/{$karim['id']}/share-link")->assertNoContent();
        $this->postJson('/api/v1/shared-dues/view', ['token' => $token])->assertNotFound();
    }

    public function test_expired_link_and_other_accounts_are_blocked(): void
    {
        [$user, , $base] = $this->makeAccount('a@example.com');
        [$other, , $otherBase] = $this->makeAccount('b@example.com');
        $karim = $this->makeDue($user, $base, 'Karim', 500);
        $token = $this->actingAs($user)->postJson("{$base}/people/{$karim['id']}/share-link")->json('token');

        $this->actingAs($other)->postJson("{$otherBase}/people/{$karim['id']}/share-link")->assertNotFound();
        $this->actingAs($other)->postJson("{$base}/people/{$karim['id']}/share-link")->assertForbidden();

        $this->travel(31)->days();
        $this->postJson('/api/v1/shared-dues/view', ['token' => $token])->assertNotFound();
    }

    public function test_samity_tracks_payments_and_turns(): void
    {
        [$user, , $base] = $this->makeAccount('a@example.com');
        [$other, , $otherBase] = $this->makeAccount('b@example.com');
        $month = now('Asia/Dhaka')->format('Y-m');

        $id = $this->actingAs($user)->postJson("{$base}/samities", ['name' => 'বাজার সমিতি', 'monthly_amount' => 1000, 'start_month' => $month])
            ->assertCreated()->json('data.id');
        $first = $this->actingAs($user)->postJson("{$base}/samities/{$id}/members", ['name' => 'A'])->json('data.id');
        $this->actingAs($user)->postJson("{$base}/samities/{$id}/members", ['name' => 'B'])->assertCreated();
        $this->actingAs($user)->putJson("{$base}/samities/{$id}/members/{$first}/payment", ['month' => $month, 'paid' => true])->assertOk();

        $this->actingAs($user)->getJson("{$base}/samities?month={$month}")
            ->assertJsonPath('data.0.turn_member_id', $first)
            ->assertJsonPath('data.0.collected', '1000.0000')
            ->assertJsonPath('data.0.expected', '2000.0000');

        $this->actingAs($other)->deleteJson("{$otherBase}/samities/{$id}")->assertNotFound();
    }

    public function test_daily_spend_subtracts_what_must_be_paid(): void
    {
        $this->travelTo(now()->setDate(2026, 6, 21)->setTime(6, 0)); // 10 days left in June
        [$user, , $base] = $this->makeAccount('a@example.com');
        $this->actingAs($user)->postJson("{$base}/wallets", ['name' => 'Cash', 'type' => 'cash', 'opening_balance' => 1500])->assertCreated();
        $this->makeDue($user, $base, 'Supplier', 500, 'payable');

        $this->actingAs($user)->getJson("{$base}/daily-spend")
            ->assertOk()
            ->assertJsonPath('days_left', 10)
            ->assertJsonPath('per_day', '100.00');
    }

    public function test_quick_entries_lists_only_repeated_expenses_of_this_account(): void
    {
        [$user, , $base] = $this->makeAccount('q@example.com');
        [$other, , $otherBase] = $this->makeAccount('o@example.com');
        $add = fn ($who, $url, $amount, $text, $type = 'expense') => $this->actingAs($who)->postJson("{$url}/transactions", [
            'type' => $type, 'amount' => $amount, 'description' => $text, 'occurred_at' => now()->toDateString(),
        ])->assertCreated();

        foreach (range(1, 3) as $i) {
            $add($user, $base, 20, 'চা');
        }
        $add($user, $base, 60, 'রিকশা');
        $add($user, $base, 60, 'রিকশা');
        $add($user, $base, 500, 'একবার');
        $add($user, $base, 900, 'আয়', 'income');
        $add($user, $base, 900, 'আয়', 'income');
        $add($other, $otherBase, 77, 'অন্য');
        $add($other, $otherBase, 77, 'অন্য');

        $this->actingAs($user)->getJson("{$base}/quick-entries")
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.description', 'চা')
            ->assertJsonPath('data.0.times', 3)
            ->assertJsonPath('data.1.description', 'রিকশা');

        $this->actingAs($other)->getJson("{$base}/quick-entries")->assertForbidden();
    }

    public function test_entry_check_flags_duplicates_and_unusually_large_expenses(): void
    {
        [$user, $account, $base] = $this->makeAccount('c@example.com');
        [$other] = $this->makeAccount('d@example.com');
        $category = \App\Models\Category::where('account_id', $account->id)->where('type', 'expense')->firstOrFail();
        $add = fn ($amount, $daysAgo = 0) => $this->actingAs($user)->postJson("{$base}/transactions", [
            'type' => 'expense', 'amount' => $amount, 'category_id' => $category->id,
            'occurred_at' => now('Asia/Dhaka')->subDays($daysAgo)->toDateString(),
        ])->assertCreated();

        foreach (range(1, 5) as $day) {
            $add(100, $day);
        }
        $this->actingAs($user)->getJson("{$base}/entry-check")
            ->assertOk()->assertJsonCount(0, 'duplicates')->assertJsonCount(0, 'large');

        $add(2000);
        $add(70);
        $add(70);

        $this->actingAs($user)->getJson("{$base}/entry-check")
            ->assertOk()
            ->assertJsonCount(1, 'duplicates')
            ->assertJsonCount(2, 'duplicates.0')
            ->assertJsonCount(1, 'large')
            ->assertJsonPath('large.0.usual', '100.00');

        $this->actingAs($other)->getJson("{$base}/entry-check")->assertForbidden();
    }

    public function test_forecast_needs_history_and_estimates_a_run_out_date(): void
    {
        [$user, , $base] = $this->makeAccount('f@example.com');
        $this->actingAs($user)->postJson("{$base}/wallets", [
            'name' => 'ক্যাশ', 'type' => 'cash', 'currency' => 'BDT', 'opening_balance' => 1000,
        ])->assertCreated();
        $today = now('Asia/Dhaka');
        $add = fn ($daysAgo) => $this->actingAs($user)->postJson("{$base}/transactions", [
            'type' => 'expense', 'amount' => 100, 'occurred_at' => $today->copy()->subDays($daysAgo)->toDateString(),
        ])->assertCreated();

        $add(0);
        $this->actingAs($user)->getJson("{$base}/forecast")->assertOk()->assertJsonPath('enough_data', false);

        // 1000 spent over 10 days is 100 a day, so 1000 in hand lasts 10 more days.
        foreach (range(1, 9) as $day) {
            $add($day);
        }
        $this->actingAs($user)->getJson("{$base}/forecast")
            ->assertOk()
            ->assertJsonPath('per_day', '100.00')
            ->assertJsonPath('run_out_date', $today->copy()->addDays(10)->toDateString());
    }

    public function test_due_ranking_puts_the_oldest_debt_first(): void
    {
        [$user, , $base] = $this->makeAccount('r@example.com');
        $this->makeDue($user, $base, 'New', 900);
        $person = $this->actingAs($user)->postJson("{$base}/people", ['name' => 'Old'])->assertCreated()->json('data');
        $this->actingAs($user)->postJson("{$base}/dues", [
            'person_id' => $person['id'], 'direction' => 'receivable', 'amount' => 100,
            'occurred_at' => now('Asia/Dhaka')->subDays(40)->toDateString(),
        ])->assertCreated();
        $this->makeDue($user, $base, 'Lender', 50, 'payable');

        $this->actingAs($user)->getJson("{$base}/due-ranking")
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.name', 'Old')
            ->assertJsonPath('data.0.days_old', 40);
    }

    public function test_summary_gives_month_and_today_totals(): void
    {
        [$user, , $base] = $this->makeAccount('s@example.com');
        $today = now('Asia/Dhaka');
        $add = fn ($type, $amount, $date) => $this->actingAs($user)->postJson("{$base}/transactions", [
            'type' => $type, 'amount' => $amount, 'occurred_at' => $date,
        ])->assertCreated();
        $add('income', 500, $today->toDateString());
        $add('expense', 120, $today->toDateString());
        $add('expense', 80, $today->copy()->startOfMonth()->subDay()->toDateString());
        $this->makeDue($user, $base, 'Karim', 300);

        $this->actingAs($user)->getJson("{$base}/summary")
            ->assertOk()
            ->assertJsonPath('today.income', '500.00')
            ->assertJsonPath('today.expense', '120.00')
            ->assertJsonPath('today.new_receivable', '300.00')
            ->assertJsonPath('this_month.expense', '120.00')
            ->assertJsonPath('last_month.expense', '80.00')
            ->assertJsonPath('last_month.categories.0.total', '80.00');
    }

    public function test_price_per_unit_is_compared_with_the_last_purchase(): void
    {
        [$user, , $base] = $this->makeAccount('p@example.com');
        [$other, , $otherBase] = $this->makeAccount('p2@example.com');
        $add = fn ($quantity, $total, $date) => $this->actingAs($user)->postJson("{$base}/prices", [
            'item' => 'চাল', 'unit' => 'কেজি', 'quantity' => $quantity, 'total' => $total, 'bought_at' => $date,
        ])->assertCreated()->json('data');
        $add(5, 300, '2026-12-01');
        $latest = $add(2, 140, '2026-12-20');

        $this->actingAs($user)->getJson("{$base}/prices")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.price', '70.00')
            ->assertJsonPath('data.0.previous_price', '60.00');

        $this->actingAs($other)->deleteJson("{$otherBase}/prices/{$latest['id']}")->assertNotFound();
        $this->actingAs($other)->getJson("{$base}/prices")->assertForbidden();
    }
}
