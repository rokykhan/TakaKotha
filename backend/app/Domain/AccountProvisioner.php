<?php

namespace App\Domain;

use App\Models\Account;
use App\Models\AccountSetting;
use App\Models\Category;
use App\Models\ReportSetting;
use App\Models\User;
use Illuminate\Support\Facades\DB;

class AccountProvisioner
{
    public function provision(User $user, string $name, string $kind = 'personal', string $currency = 'BDT'): Account
    {
        return DB::transaction(function () use ($user, $name, $kind, $currency) {
            $account = Account::create([
                'owner_id' => $user->id,
                'name' => $name,
                'kind' => $kind,
                'base_currency' => $currency,
                'is_archived' => false,
            ]);

            $account->members()->attach($user->id, ['role' => 'owner']);

            AccountSetting::create([
                'account_id' => $account->id,
                'custom_currency_symbol' => $currency === 'USD' ? '$' : ($currency === 'EUR' ? '€' : ($currency === 'INR' ? '₹' : '৳')),
                'auto_category_enabled' => true,
                'multi_currency_enabled' => false,
                'carryover_mode' => 'net_balance',
                'sms_enabled' => true,
                'sms_template' => 'প্রিয় {person_name}, আপনার {amount} টাকা {direction} বাকি রয়েছে। ধন্যবাদ — {account_name}',
            ]);

            ReportSetting::create([
                'account_id' => $account->id,
                'company_name' => $name,
                'subtitle' => 'Income & Expense Statement',
                'currency_symbol' => $currency === 'USD' ? '$' : '৳',
                'entry_order' => 'chronological',
                'report_locale' => 'bn',
            ]);

            $defaults = [
                ['name' => 'Salary', 'name_bn' => 'বেতন', 'type' => 'income', 'color' => '#10b981'],
                ['name' => 'Business', 'name_bn' => 'ব্যবসা', 'type' => 'income', 'color' => '#0d9488'],
                ['name' => 'Freelance', 'name_bn' => 'ফ্রিল্যান্স', 'type' => 'income', 'color' => '#06b6d4'],
                ['name' => 'Gift', 'name_bn' => 'উপহার / অন্যান্য', 'type' => 'income', 'color' => '#6366f1'],
                ['name' => 'Food', 'name_bn' => 'খাবার ও বাজার', 'type' => 'expense', 'color' => '#f43f5e'],
                ['name' => 'Rent', 'name_bn' => 'বাসা ভাড়া', 'type' => 'expense', 'color' => '#ec4899'],
                ['name' => 'Transport', 'name_bn' => 'যাতায়াত', 'type' => 'expense', 'color' => '#f97316'],
                ['name' => 'Bills', 'name_bn' => 'বিল ও ইউটিলিটি', 'type' => 'expense', 'color' => '#eab308'],
                ['name' => 'Shopping', 'name_bn' => 'কেনাকাটা', 'type' => 'expense', 'color' => '#8b5cf6'],
                ['name' => 'Health', 'name_bn' => 'চিকিৎসা', 'type' => 'expense', 'color' => '#ef4444'],
                ['name' => 'Education', 'name_bn' => 'শিক্ষা', 'type' => 'expense', 'color' => '#3b82f6'],
                ['name' => 'Other', 'name_bn' => 'অন্যান্য', 'type' => 'expense', 'color' => '#64748b'],
            ];

            foreach ($defaults as $cat) {
                Category::create([
                    'account_id' => $account->id,
                    'name' => $cat['name'],
                    'name_bn' => $cat['name_bn'],
                    'type' => $cat['type'],
                    'color' => $cat['color'],
                    'is_default' => true,
                ]);
            }

            return $account->load('settings');
        });
    }
}
