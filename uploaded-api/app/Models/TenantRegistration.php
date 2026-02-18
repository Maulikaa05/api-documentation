<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class TenantRegistration extends Model
{
    use HasFactory;

    protected $fillable = [
        'tenant_id',
        'paid_rent',
        'paid_advance',
        'total_amount',
        'due',
        'paid_date',
        'registration_fees',
    ];

    public function tenant()
    {
        return $this->belongsTo(Tenant::class);
    }
}
