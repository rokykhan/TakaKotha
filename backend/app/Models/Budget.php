<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Budget extends Model
{
    protected $fillable = [
        'account_id',
        'category_id',
        'year_month',
        'limit_mode',
        'percent_of_income',
        'limit_amount',
        'currency',
        'alert_threshold_pct',
        'is_recurring',
        'color',
    ];

    protected function casts(): array
    {
        return [
            'limit_amount' => 'decimal:4',
            'percent_of_income' => 'decimal:2',
            'alert_threshold_pct' => 'integer',
            'is_recurring' => 'boolean',
        ];
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }
}
