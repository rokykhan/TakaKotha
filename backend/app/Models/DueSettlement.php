<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class DueSettlement extends Model
{
    protected $fillable = [
        'due_record_id',
        'wallet_id',
        'amount',
        'settled_at',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:4',
            'settled_at' => 'datetime',
        ];
    }
}
