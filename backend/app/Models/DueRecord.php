<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class DueRecord extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'account_id',
        'person_id',
        'direction',
        'amount',
        'settled_amount',
        'currency',
        'status',
        'due_date',
        'note',
        'occurred_at',
    ];

    protected $appends = ['remaining_amount'];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:4',
            'settled_amount' => 'decimal:4',
            'due_date' => 'date:Y-m-d',
            'occurred_at' => 'date:Y-m-d',
        ];
    }

    public function getRemainingAmountAttribute(): string
    {
        return bcsub((string) $this->amount, (string) $this->settled_amount, 4);
    }

    public function person(): BelongsTo
    {
        return $this->belongsTo(Person::class);
    }

    public function settlements(): HasMany
    {
        return $this->hasMany(DueSettlement::class);
    }
}
