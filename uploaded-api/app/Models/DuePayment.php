<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class DuePayment extends Model
{
    protected $fillable = [
        'tenant_id',
        'due_date',
        'due_amount',
        'status',
        'rent_due',
        'washing_machine_usages',
        'washing_due',
        'days_stayed',
        'days_in_month',
        'move_in_date',
        'original_rent',
        'property_id',
    ];

    // If you have a Tenant model
    public function tenant()
    {
        return $this->belongsTo(Tenant::class);
    }

    public function tenantPayment()
    {
        return $this->hasOne(TenantPayment::class);
    }

    public function property()
    {
        return $this->belongsTo(Property::class);
    }
}
