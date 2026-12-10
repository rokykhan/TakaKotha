<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class StarLedger extends Model
{
    protected $table = 'star_ledger';

    protected $fillable = [
        'user_id',
        'delta',
        'reason',
        'reference_type',
        'reference_id',
        'balance_after',
    ];
}
