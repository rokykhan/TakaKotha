<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SavingsContribution extends Model
{
    protected $fillable = [
        'savings_goal_id',
        'wallet_id',
        'type',
        'amount',
        'occurred_at',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:4',
            'occurred_at' => 'datetime',
        ];
    }
}
