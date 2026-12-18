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

