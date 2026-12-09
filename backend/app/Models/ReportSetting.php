<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Storage;

class ReportSetting extends Model
{
    protected $fillable = [
        'account_id',
        'logo_path',
        'company_name',
        'subtitle',
        'phone',
        'email',
        'address',
        'signature_path',
        'signer_name',
        'signer_designation',
        'currency_symbol',
        'entry_order',
        'report_locale',
    ];

    protected $appends = ['logo_url', 'signature_url'];

    public function getLogoUrlAttribute(): ?string
    {
        return $this->logo_path ? Storage::disk('public')->url($this->logo_path) : null;
    }

    public function getSignatureUrlAttribute(): ?string
    {
        return $this->signature_path ? Storage::disk('public')->url($this->signature_path) : null;
    }
}
