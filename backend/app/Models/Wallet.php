<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Wallet extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'account_id',
        'name',
        'type',
        'currency',
        'opening_balance',
        'current_balance',
        'color',
        'is_archived',
    ];

    protected function casts(): array
    {
        return [
            'opening_balance' => 'decimal:4',
            'current_balance' => 'decimal:4',
            'is_archived' => 'boolean',
        ];
    }
}
