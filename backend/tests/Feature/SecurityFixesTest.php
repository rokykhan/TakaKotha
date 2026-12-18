<?php

namespace Tests\Feature;

use App\Domain\AccountProvisioner;
use App\Models\Category;
use App\Models\FamilyInvitation;
use App\Models\Transaction;
use App\Models\User;
use App\Models\UserPreference;
use App\Models\UserSecurity;
use App\Models\Wallet;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

class SecurityFixesTest extends TestCase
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

    public function test_update_transaction_blocks_cross_account_wallet_and_category(): void
    {
        [$userA, $accountA] = $this->createUserWithAccount('sec-a@example.com', 'User A');
        [$userB, $accountB] = $this->createUserWithAccount('sec-b@example.com', 'User B');

        $walletB = Wallet::create([
            'account_id' => $accountB->id,
            'name' => 'Secret Bank B',
            'type' => 'bank',
            'currency' => 'BDT',
            'opening_balance' => 99999,
            'current_balance' => 99999,
        ]);

        $categoryB = Category::where('account_id', $accountB->id)->firstOrFail();

        $txA = Transaction::create([
            'account_id' => $accountA->id,
            'type' => 'expense',
            'amount' => 100,
            'currency' => 'BDT',
            'exchange_rate' => 1,
            'base_amount' => 100,
            'description' => 'Lunch',
            'occurred_at' => now()->toDateString(),
            'created_by' => $userA->id,
        ]);

        // Cross-account wallet ID must be rejected
        $this->actingAs($userA)
            ->putJson("/api/v1/accounts/{$accountA->id}/transactions/{$txA->id}", [
                'type' => 'expense',
                'amount' => 100,
                'wallet_id' => $walletB->id,
                'occurred_at' => now()->toDateString(),
            ])
            ->assertStatus(404);

        // Cross-account category ID must be rejected
        $this->actingAs($userA)
            ->putJson("/api/v1/accounts/{$accountA->id}/transactions/{$txA->id}", [
                'type' => 'expense',
                'amount' => 100,
                'category_id' => $categoryB->id,
                'occurred_at' => now()->toDateString(),
            ])
            ->assertStatus(404);

        // Neither wallet B nor tx A should be altered
        $this->assertEquals('99999.0000', $walletB->fresh()->current_balance);
        $this->assertNull($txA->fresh()->wallet_id);
        $this->assertNull($txA->fresh()->category_id);
    }

    public function test_admin_cannot_invite_or_demote_account_owner(): void
    {
        [$owner, $account] = $this->createUserWithAccount('owner-sec@example.com', 'Owner');
        [$admin] = $this->createUserWithAccount('admin-sec@example.com', 'Admin');

        $account->members()->attach($admin->id, ['role' => 'admin']);

        $this->actingAs($admin)
            ->postJson("/api/v1/accounts/{$account->id}/invitations", [
                'email' => $owner->email,
                'role' => 'viewer',
            ])
            ->assertStatus(422);

        $ownerPivot = $account->members()->where('users.id', $owner->id)->firstOrFail()->pivot;
        $this->assertEquals('owner', $ownerPivot->role);

        // Also case-insensitive check
        $this->actingAs($admin)
            ->postJson("/api/v1/accounts/{$account->id}/invitations", [
                'email' => strtoupper($owner->email),
                'role' => 'viewer',
            ])
            ->assertStatus(422);

        $ownerPivot = $account->members()->where('users.id', $owner->id)->firstOrFail()->pivot;
        $this->assertEquals('owner', $ownerPivot->role);
    }

    public function test_invitation_requires_existing_user_acceptance_before_joining(): void
    {
        [$owner, $account] = $this->createUserWithAccount('inv-owner@example.com', 'Owner');
        [$invitee] = $this->createUserWithAccount('inv-user@example.com', 'Invitee');
        $invitee->forceFill(['email_verified_at' => now()])->save();

        $res = $this->actingAs($owner)
            ->postJson("/api/v1/accounts/{$account->id}/invitations", [
                'email' => $invitee->email,
                'role' => 'editor',
            ])
            ->assertCreated();

        $token = $res->json('data.token');
        $this->assertEquals('pending', $res->json('data.status'));

        // User must NOT be a member yet
        $this->assertFalse($account->members()->where('users.id', $invitee->id)->exists());

        // Access to account must still be denied before accepting
        $this->actingAs($invitee)
            ->getJson("/api/v1/accounts/{$account->id}/dashboard")
            ->assertForbidden();

        // Invitee sees the pending invitation
        $this->actingAs($invitee)
            ->getJson('/api/v1/invitations')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.token', $token);

        // Invitee accepts
        $this->actingAs($invitee)
            ->postJson("/api/v1/invitations/{$token}/accept")
            ->assertOk();

        $this->assertTrue($account->members()->where('users.id', $invitee->id)->exists());
        $this->assertEquals(
            'editor',
            $account->members()->where('users.id', $invitee->id)->firstOrFail()->pivot->role
        );
        $this->assertEquals('accepted', FamilyInvitation::where('token', $token)->firstOrFail()->status);

        // Now invitee can access dashboard
        $this->actingAs($invitee)
            ->getJson("/api/v1/accounts/{$account->id}/dashboard")
            ->assertOk();
    }

    public function test_invitation_decline_and_revoke_work(): void
    {
        [$owner, $account] = $this->createUserWithAccount('dec-owner@example.com', 'Owner');
        [$invitee] = $this->createUserWithAccount('dec-user@example.com', 'Invitee');
        [$other] = $this->createUserWithAccount('dec-other@example.com', 'Other');

        $inv = $this->actingAs($owner)
            ->postJson("/api/v1/accounts/{$account->id}/invitations", [
                'email' => $invitee->email,
                'role' => 'viewer',
            ])
            ->assertCreated()
            ->json('data');

        // Another user cannot accept or decline someone else's invitation
        $this->actingAs($other)
            ->postJson("/api/v1/invitations/{$inv['token']}/accept")
            ->assertForbidden();

        // Invitee declines
        $this->actingAs($invitee)
            ->postJson("/api/v1/invitations/{$inv['token']}/decline")
            ->assertOk();

        $this->assertFalse($account->members()->where('users.id', $invitee->id)->exists());
        $this->assertEquals('declined', FamilyInvitation::findOrFail($inv['id'])->status);

        // Owner creates another and revokes it
        $inv2 = $this->actingAs($owner)
            ->postJson("/api/v1/accounts/{$account->id}/invitations", [
                'email' => $invitee->email,
                'role' => 'viewer',
            ])
            ->assertCreated()
            ->json('data');

        $this->actingAs($owner)
            ->deleteJson("/api/v1/accounts/{$account->id}/invitations/{$inv2['id']}")
            ->assertNoContent();

        $this->assertEquals('revoked', FamilyInvitation::findOrFail($inv2['id'])->status);

        $this->actingAs($invitee)
            ->postJson("/api/v1/invitations/{$inv2['token']}/accept")
            ->assertStatus(422);
    }

    public function test_pin_lock_is_enforced_by_api_middleware(): void
    {
        [$user, $account] = $this->createUserWithAccount('pin-mw@example.com');

        // Setup PIN
        $this->actingAs($user)
            ->postJson('/api/v1/pin/setup', [
                'pin' => '1234',
                'pin_confirmation' => '1234',
            ])
            ->assertOk();

        // Without pin_verified in session, protected endpoints MUST return 423 Locked
        $this->actingAs($user)
            ->getJson("/api/v1/accounts/{$account->id}/dashboard")
            ->assertStatus(423)
            ->assertJsonPath('pin_required', true);

        $this->actingAs($user)
            ->postJson("/api/v1/accounts/{$account->id}/transactions", [
                'type' => 'expense',
                'amount' => 50,
                'occurred_at' => now()->toDateString(),
            ])
            ->assertStatus(423);

        // Cannot overwrite PIN while locked
        $this->actingAs($user)
            ->postJson('/api/v1/pin/setup', [
                'pin' => '9999',
                'pin_confirmation' => '9999',
            ])
            ->assertStatus(423);

        // /me and /pin/verify remain accessible while locked
        $this->actingAs($user)
            ->getJson('/api/v1/me')
            ->assertOk()
            ->assertJsonPath('user.pin_enabled', true)
            ->assertJsonPath('user.pin_verified', false);

        // With a stateful origin, verifying the PIN unlocks the session for protected routes
        $this->actingAs($user)
            ->withHeader('Origin', 'http://localhost')
            ->getJson("/api/v1/accounts/{$account->id}/dashboard")
            ->assertStatus(423);

        $this->actingAs($user)
            ->withoutMiddleware(\Illuminate\Foundation\Http\Middleware\ValidateCsrfToken::class)
            ->withHeader('Origin', 'http://localhost')
            ->postJson('/api/v1/pin/verify', ['pin' => '1234'])
            ->assertOk();

        $this->actingAs($user)
            ->withHeader('Origin', 'http://localhost')
            ->getJson("/api/v1/accounts/{$account->id}/dashboard")
            ->assertOk();

        $this->actingAs($user)
            ->withHeader('Origin', 'http://localhost')
            ->getJson('/api/v1/me')
            ->assertOk()
            ->assertJsonPath('user.pin_verified', true);
    }

    public function test_disable_and_enable_2fa_require_current_password(): void
    {
        [$user] = $this->createUserWithAccount('2fa-pw@example.com');

        // Enabling 2FA without password must fail
        $this->actingAs($user)
            ->postJson('/api/v1/security/2fa/enable', [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['password']);

        // Enabling with wrong password must fail
        $this->actingAs($user)
            ->postJson('/api/v1/security/2fa/enable', ['password' => 'wrong-pass'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['password']);

        // Enabling with correct password succeeds
        $secret = $this->actingAs($user)
            ->postJson('/api/v1/security/2fa/enable', ['password' => 'password123'])
            ->assertOk()
            ->json('secret');

        $google2fa = new Google2FA();
        $this->actingAs($user)
            ->postJson('/api/v1/security/2fa/confirm', ['code' => $google2fa->getCurrentOtp($secret)])
            ->assertOk();

        // Trying to re-enable (reset) while confirmed must be rejected
        $this->actingAs($user)
            ->postJson('/api/v1/security/2fa/enable', ['password' => 'password123'])
            ->assertStatus(422);

        $this->assertNotNull($user->security()->first()->two_factor_confirmed_at);

        // Disabling 2FA without password must fail
        $this->actingAs($user)
            ->deleteJson('/api/v1/security/2fa', [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['password']);

        // Disabling with wrong password must fail
        $this->actingAs($user)
            ->deleteJson('/api/v1/security/2fa', ['password' => 'wrong-pass'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['password']);

        $this->assertNotNull($user->security()->first()->two_factor_confirmed_at);

        // Disabling with correct password succeeds
        $this->actingAs($user)
            ->deleteJson('/api/v1/security/2fa', ['password' => 'password123'])
            ->assertOk();

        $this->assertNull($user->security()->first()->two_factor_confirmed_at);
    }

    public function test_2fa_confirmation_is_rate_limited(): void
    {
        [$user] = $this->createUserWithAccount('2fa-rl@example.com');

        $this->actingAs($user)
            ->postJson('/api/v1/security/2fa/enable', ['password' => 'password123'])
            ->assertOk();

        $hit429 = false;
        for ($i = 0; $i < 10; $i++) {
            $resp = $this->actingAs($user)
                ->postJson('/api/v1/security/2fa/confirm', ['code' => '000000']);
            if ($resp->status() === 429) {
                $hit429 = true;
                break;
            }
        }

        $this->assertTrue($hit429, 'Expected 2FA confirmation endpoint to rate limit with 429.');
    }

    public function test_sms_reminder_is_rate_limited(): void
    {
        [$user, $account] = $this->createUserWithAccount('sms-rl@example.com');

        $person = $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/people", [
            'name' => 'Karim',
            'phone' => '01711111111',
        ])->assertCreated()->json('data');

        $due = $this->actingAs($user)->postJson("/api/v1/accounts/{$account->id}/dues", [
            'person_id' => $person['id'],
            'direction' => 'receivable',
            'amount' => 500,
            'occurred_at' => now()->toDateString(),
        ])->assertCreated()->json('data');

        $hit429 = false;
        for ($i = 0; $i < 10; $i++) {
            $resp = $this->actingAs($user)
                ->postJson("/api/v1/accounts/{$account->id}/dues/{$due['id']}/remind-sms");
            if ($resp->status() === 429) {
                $hit429 = true;
                break;
            }
        }

        $this->assertTrue($hit429, 'Expected SMS reminder endpoint to rate limit with 429.');
    }
}
