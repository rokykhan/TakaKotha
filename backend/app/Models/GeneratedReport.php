<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class GeneratedReport extends Model
{
    protected $fillable = [
        'account_id',
        'user_id',
        'type',
        'range_type',
        'date_from',
        'date_to',
        'file_path',
        'status',
        'expires_at',
    ];

    protected function casts(): array
    {
        return [
            'date_from' => 'date:Y-m-d',
            'date_to' => 'date:Y-m-d',
            'expires_at' => 'datetime',
        ];
    }
}
