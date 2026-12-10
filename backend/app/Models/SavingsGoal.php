<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class SavingsGoal extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'account_id',
        'name',
        'target_amount',
        'current_amount',
        'currency',
        'target_date',
        'notes',
        'status',
    ];

    protected $appends = ['percent_complete'];

    protected function casts(): array
    {
        return [
            'target_amount' => 'decimal:4',
            'current_amount' => 'decimal:4',
            'target_date' => 'date:Y-m-d',
        ];
    }

    public function getPercentCompleteAttribute(): ?float
    {
        if ($this->target_amount === null || bccomp((string) $this->target_amount, '0', 4) <= 0) {
            return null;
        }
        return round(((float) $this->current_amount / (float) $this->target_amount) * 100, 2);
    }

    public function contributions(): HasMany
    {
        return $this->hasMany(SavingsContribution::class);
    }
}
