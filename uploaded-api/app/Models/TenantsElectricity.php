<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Factories\HasFactory;

class TenantsElectricity extends Model
{
    use HasFactory;

    protected $fillable = [
        'electricity_id', 'tenant_id', 'unit_consumed', 'bill', 'daily_reading_id', 'room_id', 'billing_date'
    ];

    public function electricity()
    {
        return $this->belongsTo(Electricity::class, 'electricity_id');
    }

    public function dailyReading()
    {
        return $this->belongsTo(DailyMeterReading::class, 'daily_reading_id');
    }

    public function room()
    {
        return $this->belongsTo(Room::class, 'room_id');
    }

    public function tenant()
    {
        return $this->belongsTo(Tenant::class, 'tenant_id');
    }
}
