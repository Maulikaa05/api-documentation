<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class TenantRental extends Model
{
    use HasFactory;

    protected $fillable = [
        'tenant_id', 'rental_type', 'rent', 'maintenance',
        'security_deposit', 'agreement_start_date', 'move_in_date',
        'agreement_duration', 'lock_in_period', 'notice_period'
    ];

    public function tenant()
    {
        return $this->belongsTo(Tenant::class);
    }
}
