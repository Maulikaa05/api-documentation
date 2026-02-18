<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class RoomOption extends Model
{
    use HasFactory;

    protected $fillable = [
        'property_id',
        'security_deposit',
        'agreement_duration',
        'lockin_period',
        'notice_period'
    ];

    public function property() {
        return $this->belongsTo(Property::class);
    }
}
