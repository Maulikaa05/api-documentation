<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class TenantPayment extends Model
{
    use HasFactory;

    protected $fillable = ['tenant_id', 'amount_paid', 'payment_date', 'status', 'due_payment_id', 'token'];

    public function paymentDetails()
    {
        return $this->hasMany(PaymentDetail::class, 'tenant_payment_id');
    }

    public function tenant()
    {
        return $this->belongsTo(Tenant::class);
    }

    public function duePayment()
    {
        return $this->belongsTo(DuePayment::class);
    }
}
