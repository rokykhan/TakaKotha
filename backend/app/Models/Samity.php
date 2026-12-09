<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Samity extends Model
{
    protected $table = 'samities';

    protected $fillable = ['account_id', 'name', 'monthly_amount', 'start_month'];

    protected function casts(): array
    {
        return ['monthly_amount' => 'decimal:4'];
    }

    public function members(): HasMany
    {
        return $this->hasMany(SamityMember::class)->orderBy('turn_order')->orderBy('id');
    }
}
