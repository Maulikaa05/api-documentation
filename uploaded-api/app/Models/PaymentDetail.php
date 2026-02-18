<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class PaymentDetail extends Model
{
    protected $fillable = [
        'tenant_payment_id',
        'tenant_id',
        'property_id',
        'amount_paid',
        'payment_date',
        'payment_mode',
        'utr_or_reference_number',
        'received_by',
        'remarks',
    ];

    public function tenantPayment()
    {
        return $this->belongsTo(TenantPayment::class, 'tenant_payment_id');
    }
    public function property()
    {
        return $this->belongsTo(Property::class);
    }
}
