<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class DueShareLink extends Model
{
    protected $fillable = [
        'account_id', 'person_id', 'created_by', 'token_hash', 'expires_at', 'revoked_at',
        'response', 'response_note', 'response_fingerprint', 'responded_at',
    ];

    protected $hidden = ['token_hash'];

    protected function casts(): array
    {
        return ['expires_at' => 'datetime', 'revoked_at' => 'datetime', 'responded_at' => 'datetime'];
    }
}
