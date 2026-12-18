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
            'note' => 'private note', 'occurred_at' => now()->toDateString(),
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
}
