<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class WashingMachineUsage extends Model
{
    use HasFactory;

    protected $fillable = [
        'tenant_id',
        'property_id',
        'date',
        'usage_token',
    ];

    public function tenant()
    {
        return $this->belongsTo(Tenant::class);
    }

    public function property()
    {
        return $this->belongsTo(Property::class);
    }
}
