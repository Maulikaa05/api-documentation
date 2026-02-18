<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

use Illuminate\Support\Str;

class Bed extends Model
{
    use HasFactory;

    protected $fillable = ['id', 'room_id', 'property_id', 'name', 'status', 'price', 'position', 'one_month_rent', 'daily_rent', 'advance', 'one_month_advance', 'daily_advance', 'occupancy_status'];
    public $incrementing = false;
    protected $keyType = 'string';

    protected static function boot()
    {
        parent::boot();
        static::creating(function ($bed) {
            $bed->id = Str::uuid();
        });
    }

    public function moveInRequests()
    {
        return $this->hasMany(MoveInRequest::class);
    }

    public function moveOutRequests()
    {
        return $this->hasMany(MoveOutRequest::class);
    }

    public function room()
    {
        return $this->belongsTo(Room::class);
    }

    public function property()
    {
        return $this->belongsTo(Property::class);
    }

    public function tenantBeds()
    {
        return $this->hasMany(TenantBed::class);
    }

    public function tenants()
    {
        return $this->hasManyThrough(Tenant::class, TenantBed::class, 'bed_id', 'id', 'id', 'tenant_id');
    }
}
