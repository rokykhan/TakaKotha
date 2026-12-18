<?php

namespace Tests\Feature;

use App\Domain\AccountProvisioner;
use App\Models\Category;
use App\Models\Transaction;
use App\Models\User;
use App\Models\UserPreference;
use App\Models\UserSecurity;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class PremiumAndExtensionsTest extends TestCase
{
    use RefreshDatabase;

    private function createUserWithAccount(string $email): array
    {
        $user = User::create([
            'name' => 'Ext User',
            'email' => $email,
            'password' => 'password123',
            'star_balance' => 10,
        ]);
        UserPreference::create(['user_id' => $user->id]);
        UserSecurity::create(['user_id' => $user->id]);
        $account = app(AccountProvisioner::class)->provision($user, 'Main', 'personal', 'BDT');

        return [$user, $account];
    }

    public function test_receipt_upload_preview_cross_account_block_and_cleanup(): void
    {
        Storage::fake('local');
        [$userA, $accountA] = $this->createUserWithAccount('rcpt-a@example.com');
        [$userB] = $this->createUserWithAccount('rcpt-b@example.com');

        $file = UploadedFile::fake()->image('receipt.jpg', 300, 300);

        $tx = $this->actingAs($userA)->post("/api/v1/accounts/{$accountA->id}/transactions", [
            'type' => 'expense',
            'amount' => 120,
            'description' => 'Groceries',
            'occurred_at' => now()->toDateString(),
            'receipt' => $file,
        ], ['Accept' => 'application/json'])
            ->assertCreated()
            ->json('data');

        $this->assertNotNull($tx['receipt_url']);
        $stored = Transaction::findOrFail($tx['id'])->receipt_path;
        $this->assertNotNull($stored);
        Storage::disk('local')->assertExists($stored);

        // Owner can preview receipt
        $this->actingAs($userA)
            ->get($tx['receipt_url'])
            ->assertOk();

        // Another user cannot view Account A's receipt
        $this->actingAs($userB)
            ->get($tx['receipt_url'])
            ->assertForbidden();

        // Soft-delete then force-delete cleans up file
        $this->actingAs($userA)
            ->deleteJson("/api/v1/accounts/{$accountA->id}/transactions/{$tx['id']}")
            ->assertNoContent();
        $this->actingAs($userA)
            ->deleteJson("/api/v1/accounts/{$accountA->id}/transactions/{$tx['id']}/force")
            ->assertNoContent();

        Storage::disk('local')->assertMissing($stored);
    }

    public function test_subcategory_hierarchy_and_guards(): void
    {
        [$user, $account] = $this->createUserWithAccount('subcat@example.com');

        $parent = $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/categories", [
            'name' => 'Vehicle',
            'name_bn' => 'যানবাহন',
            'type' => 'expense',
            'icon' => '🚗',
        ])->assertCreated()->json('data');

        $child = $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/categories", [
            'name' => 'Fuel',
            'name_bn' => 'জ্বালানি',
            'type' => 'expense',
            'parent_id' => $parent['id'],
            'icon' => '⛽',
        ])->assertCreated()->json('data');

        $this->assertEquals($parent['id'], $child['parent_id']);

        // Cannot nest 2 levels deep
        $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/categories", [
            'name' => 'Octane',
            'type' => 'expense',
            'parent_id' => $child['id'],
        ])->assertStatus(422);

        // Cannot mismatch type
        $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/categories", [
            'name' => 'Wrong',
            'type' => 'income',
            'parent_id' => $parent['id'],
        ])->assertStatus(422);

        // Cannot set self as parent
        $this->actingAs($user)->putJson("/api/v1/accounts/{$account->id}/categories/{$parent['id']}", [
            'name' => 'Vehicle',
            'type' => 'expense',
            'parent_id' => $parent['id'],
        ])->assertStatus(422);

        $this->assertNotNull(Category::find($child['id']));
    }

    public function test_qora_support_chat_persists_and_clears(): void
    {
        [$user] = $this->createUserWithAccount('qora@example.com');

        $res = $this->actingAs($user)
            ->postJson('/api/v1/support/messages', ['body' => 'How do I enable PIN lock?'])
            ->assertCreated();

        $this->assertCount(2, $res->json('data'));
        $this->assertEquals('user', $res->json('data.0.sender'));
        $this->assertEquals('qora', $res->json('data.1.sender'));

        $this->actingAs($user)
            ->getJson('/api/v1/support/messages')
            ->assertOk()
            ->assertJsonCount(2, 'data');

        $this->actingAs($user)
            ->deleteJson('/api/v1/support/messages')
            ->assertNoContent();

        $this->actingAs($user)
            ->getJson('/api/v1/support/messages')
            ->assertOk()
            ->assertJsonCount(0, 'data');
    }

    public function test_trial_countdown_and_billing_checkout_flag(): void
    {
        [$user] = $this->createUserWithAccount('trial@example.com');

        // Start 7-day trial once
        $this->actingAs($user)
            ->postJson('/api/v1/billing/trial/start')
            ->assertOk();

        // Second start rejected
        $this->actingAs($user)
            ->postJson('/api/v1/billing/trial/start')
            ->assertStatus(422);

        $this->actingAs($user)
            ->getJson('/api/v1/billing/overview')
            ->assertOk()
            ->assertJsonPath('subscription.is_trial_active', true);

        // Checkout returns 503 when billing is disabled
        config(['features.billing_enabled' => false]);
        $this->actingAs($user)
            ->postJson('/api/v1/billing/checkout', [
                'plan_slug' => 'yearly',
                'gateway' => 'bkash',
            ])
            ->assertStatus(503);

        // Checkout creates pending order when billing is enabled
        config(['features.billing_enabled' => true]);
        $this->actingAs($user)
            ->postJson('/api/v1/billing/checkout', [
                'plan_slug' => 'yearly',
                'gateway' => 'bkash',
            ])
            ->assertCreated()
            ->assertJsonPath('data.status', 'pending')
            ->assertJsonPath('data.gateway', 'bkash');
    }

    public function test_due_share_text_and_statement_pdf_route(): void
    {
        [$user, $account] = $this->createUserWithAccount('due-share@example.com');
        $other = $this->createUserWithAccount('due-share-other@example.com')[0];

        $person = $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/people", [
            'name' => 'Karim',
            'phone' => '01712345678',
        ])->assertCreated()->json('data');

        $due = $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/dues", [
            'person_id' => $person['id'],
            'direction' => 'receivable',
            'amount' => 1500,
            'note' => 'Shop supply',
            'occurred_at' => now()->toDateString(),
        ])->assertCreated()->json('data');

        $res = $this->actingAs($user)
            ->getJson("/api/v1/accounts/{$account->id}/dues/{$due['id']}/share-text")
            ->assertOk();

        $this->assertStringContainsString('Karim', $res->json('text'));
        $this->assertStringContainsString('https://wa.me/8801712345678', $res->json('whatsapp_url'));
        $this->assertStringContainsString('/statement/pdf', $res->json('statement_pdf_url'));

        // Cross-account access must be forbidden
        $this->actingAs($other)
            ->getJson("/api/v1/accounts/{$account->id}/dues/{$due['id']}/share-text")
            ->assertForbidden();
    }
}
