<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Factories\HasFactory;

class Electricity extends Model
{
    use HasFactory;

    protected $fillable = [
        'property_id',
        'room_id',
        'meter_reading',
        'meter_charge',
        'prev_meter_reading',
        'unit_consumed',
        'unit_consumed_charge'
    ];

    public function tenantsElectricity()
    {
        return $this->hasMany(TenantsElectricity::class, 'electricity_id');
    }

    public function room()
    {
        return $this->belongsTo(Room::class, 'room_id');
    }
}
