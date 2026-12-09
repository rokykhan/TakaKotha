<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Note extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'account_id',
        'title',
        'body',
        'is_pinned',
        'color',
    ];

    protected function casts(): array
    {
        return ['is_pinned' => 'boolean'];
    }
}
