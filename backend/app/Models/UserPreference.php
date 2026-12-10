<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class UserPreference extends Model
{
    protected $fillable = [
        'user_id',
        'locale',
        'numeral_style',
        'font_family',
        'theme',
        'timezone',
        'privacy_mode',
    ];

    protected function casts(): array
    {
        return ['privacy_mode' => 'boolean'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
