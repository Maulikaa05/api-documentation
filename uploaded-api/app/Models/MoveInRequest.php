<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class MoveInRequest extends Model
{
    protected $fillable = [
        'bed_id',
        'move_in_date',
        'status',
        'property_id',
        'move_in_reason',
        'booker_name',
        'contact_number',
        'booked_date',
        'booking_amount',
        'move_in_expiry_date',
    ];

    public function bed()
    {
        return $this->belongsTo(Bed::class);
    }

    public function tenant()
    {
        return $this->belongsTo(Tenant::class);
    }

    public function property()
    {
        return $this->belongsTo(Property::class);
    }
}
