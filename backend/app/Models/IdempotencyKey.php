<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class IdempotencyKey extends Model
{
    protected $fillable = [
        'key',
        'user_id',
        'endpoint',
        'response_body',
        'status_code',
    ];

    protected function casts(): array
    {
        return ['response_body' => 'array'];
    }
}
