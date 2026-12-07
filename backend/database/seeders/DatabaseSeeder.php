<?php

namespace Database\Seeders;

use App\Domain\AccountProvisioner;
use App\Models\AppNotification;
use App\Models\Plan;
use App\Models\StarLedger;
use App\Models\Transaction;
use App\Models\User;
use App\Models\UserPreference;
use App\Models\UserSecurity;
use App\Models\Wallet;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        // Seed plans
        Plan::updateOrCreate(['slug' => 'free'], [
            'name' => 'Free',
            'name_bn' => 'ফ্রি প্ল্যান',
            'price_monthly' => 0,
            'currency' => 'BDT',
            'features' => ['১টি ব্যক্তিগত অ্যাকাউন্ট', 'আয়-ব্যয় ও বাজেট ট্র্যাকিং', 'PDF রিপোর্ট ডাউনলোড'],
        ]);

        Plan::updateOrCreate(['slug' => 'pro'], [
            'name' => 'Pro',
            'name_bn' => 'প্রো প্ল্যান',
            'price_monthly' => 199,
            'currency' => 'BDT',
            'features' => ['একাধিক অ্যাকাউন্ট ও ওয়ালেট', 'কাস্টম ইনভয়েস লোগো ও স্বাক্ষর', 'তাগাদা SMS ও অটো-ক্যাটাগরি', 'অগ্রাধিকার সাপোর্ট'],
        ]);

        Plan::updateOrCreate(['slug' => 'family'], [
            'name' => 'Family / Team',
            'name_bn' => 'ফ্যামিলি ও টিম প্ল্যান',
            'price_monthly' => 399,
            'currency' => 'BDT',
            'features' => ['৫ জন পর্যন্ত সদস্য শেয়ারিং', 'রোল ভিত্তিক অনুমতি (Viewer/Editor/Admin)', 'সব প্রো ফিচার অন্তর্ভুক্ত'],
        ]);

        // Seed demo user
        if (User::where('email', 'demo@aybay.local')->exists()) {
            return;
        }

        $user = User::create([
            'name' => 'রহিম আহমেদ',
            'email' => 'demo@aybay.local',
            'phone' => '01700000000',
            'password' => 'password123',
            'star_balance' => 50,
        ]);

        UserPreference::create([
            'user_id' => $user->id,
            'locale' => 'bn',
            'numeral_style' => 'bn',
            'font_family' => 'hind',
            'theme' => 'light',
            'timezone' => 'Asia/Dhaka',
            'privacy_mode' => false,
        ]);

        UserSecurity::create(['user_id' => $user->id]);

        $provisioner = app(AccountProvisioner::class);
        $account = $provisioner->provision($user, 'ব্যক্তিগত হিসাব', 'personal', 'BDT');
        $provisioner->provision($user, 'আমার দোকান (ব্যবসা)', 'business', 'BDT');

        $cash = Wallet::create([
            'account_id' => $account->id,
            'name' => 'নগদ ক্যাশ',
            'type' => 'cash',
            'currency' => 'BDT',
            'opening_balance' => 10000,
            'current_balance' => 37500,
        ]);

        Wallet::create([
            'account_id' => $account->id,
            'name' => 'bKash',
            'type' => 'mfs',
            'currency' => 'BDT',
            'opening_balance' => 5000,
            'current_balance' => 5000,
        ]);

        $salaryCat = $account->categories()->where('name', 'Salary')->first();
        $foodCat = $account->categories()->where('name', 'Food')->first();
        $rentCat = $account->categories()->where('name', 'Rent')->first();

        Transaction::create([
            'account_id' => $account->id,
            'type' => 'income',
            'amount' => 45000,
            'currency' => 'BDT',
            'exchange_rate' => 1,
            'base_amount' => 45000,
            'category_id' => $salaryCat?->id,
            'wallet_id' => $cash->id,
            'description' => 'মাসিক বেতন',
            'occurred_at' => now()->startOfMonth()->addDays(1)->toDateString(),
            'created_by' => $user->id,
        ]);

        Transaction::create([
            'account_id' => $account->id,
            'type' => 'expense',
            'amount' => 12000,
            'currency' => 'BDT',
            'exchange_rate' => 1,
            'base_amount' => 12000,
            'category_id' => $rentCat?->id,
            'wallet_id' => $cash->id,
            'description' => 'বাসা ভাড়া',
            'occurred_at' => now()->startOfMonth()->addDays(3)->toDateString(),
            'created_by' => $user->id,
        ]);

        Transaction::create([
            'account_id' => $account->id,
            'type' => 'expense',
            'amount' => 5500,
            'currency' => 'BDT',
            'exchange_rate' => 1,
            'base_amount' => 5500,
            'category_id' => $foodCat?->id,
            'wallet_id' => $cash->id,
            'description' => 'সাপ্তাহিক বাজার খরচ',
            'occurred_at' => now()->toDateString(),
            'created_by' => $user->id,
        ]);

        StarLedger::create([
            'user_id' => $user->id,
            'delta' => 50,
            'reason' => 'ডেমো স্বাগতম বোনাস স্টার',
            'balance_after' => 50,
        ]);

        AppNotification::create([
            'user_id' => $user->id,
            'type' => 'welcome',
            'title' => 'টাকাকথা-তে স্বাগতম!',
            'body' => 'আপনার ডেমো অ্যাকাউন্টটি নমুনা লেনদেনসহ প্রস্তুত আছে।',
        ]);
    }
}
