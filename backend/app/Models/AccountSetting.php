<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AccountSetting extends Model
{
    protected $fillable = [
        'account_id',
        'custom_currency_symbol',
        'auto_category_enabled',
        'multi_currency_enabled',
        'carryover_mode',
        'sms_enabled',
        'sms_template',
    ];

    protected function casts(): array
    {
        return [
            'auto_category_enabled' => 'boolean',
            'multi_currency_enabled' => 'boolean',
            'sms_enabled' => 'boolean',
        ];
    }
}
