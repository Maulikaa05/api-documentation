<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Str;


class Property extends Model
{
    protected $fillable = ['name', 'branch', 'address', 'status']; // Allow mass assignment
    protected $casts = [
        'address' => 'array', // Automatically convert JSON to array
    ];

    // Automatically generate UUID when creating a new record
    protected static function boot()
    {
        parent::boot();

        static::creating(function ($property) {
            if (empty($property->uuid)) {
                $property->uuid = Str::uuid()->toString();
            }
        });
    }

    public function moveOutRequests()
    {
        return $this->hasMany(MoveOutRequest::class);
    }

    public static function createProperty($name, $branch, $address)
    {
        return self::create([
            'name' => $name,
            'branch' => $branch,
            'address' => json_encode($address) // Store address as JSON
        ]);
    }


    public function propertyDetails()
    {
        return $this->hasOne(PropertyDetail::class, 'property_id');
    }

    public function moveInRequests()
    {
        return $this->hasMany(MoveInRequest::class);
    }


    // Getter for Name
    public function getNameAttribute($value): string
    {
        return ucfirst($value);
    }

    // Setter for Name
    public function setNameAttribute($value): void
    {
        $this->attributes['name'] = strtolower($value);
    }

    // Getter for Branch
    public function getBranchAttribute($value): string
    {
        return strtoupper($value);
    }

    // Setter for Branch
    public function setBranchAttribute($value): void
    {
        $this->attributes['branch'] = ucfirst($value);
    }

    public function users(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'accesses', 'property_id', 'user_id');
    }

    public function roomTypes(): HasMany
    {
        return $this->hasMany(RoomType::class, 'property_id', 'id');
    }

    public function rental(): HasOne
    {
        return $this->hasOne(RentalDetail::class);
    }

    public function charges(): HasMany
    {
        return $this->hasMany(ChargeDetail::class);
    }

    public function floors()
    {
        return $this->hasMany(Floor::class);
    }

    public function rooms()
    {
        return $this->hasMany(Room::class);
    }

    public function beds()
    {
        return $this->hasMany(Bed::class);
    }

    public function tenants()
    {
        return $this->hasMany(Tenant::class);
    }

    public function option()
    {
        return $this->hasOne(RoomOption::class);
    }

    public function complaints()
    {
        return $this->hasMany(Complaint::class);
    }

    public function duePayments()
    {
        return $this->hasMany(\App\Models\DuePayment::class);
    }

    public function unpaidDuePayments()
    {
        return $this->hasMany(\App\Models\DuePayment::class)->where('status', 'unpaid');
    }
}
