<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class SamityMember extends Model
{
    protected $fillable = ['samity_id', 'name', 'phone', 'turn_order'];

    public function payments(): HasMany
    {
        return $this->hasMany(SamityPayment::class);
    }
}
