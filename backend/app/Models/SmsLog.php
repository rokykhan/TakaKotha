<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SmsLog extends Model
{
    protected $fillable = [
        'account_id',
        'person_id',
        'due_record_id',
        'provider',
        'to_phone',
        'body',
        'status',
        'stars_cost',
    ];
}
