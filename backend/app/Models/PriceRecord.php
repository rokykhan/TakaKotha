<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class PriceRecord extends Model
{
    protected $fillable = ['account_id', 'item', 'unit', 'quantity', 'total', 'bought_at'];

    protected function casts(): array
    {
        return [
            'quantity' => 'decimal:3',
            'total' => 'decimal:4',
            'bought_at' => 'date:Y-m-d',
        ];
    }
}
