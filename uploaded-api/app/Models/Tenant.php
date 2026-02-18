<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Tenant extends Model
{
    protected $fillable = ['name', 'mobile', 'gender', 'occupation', 'email', 'address', 'blood_group', 'emergency_contact', 'parent_contact_number', 'student_or_working', 'work_place', 'dob', 'photo', 'aadhar', 'property_id', 'status', 'uuid'];

    public function beds()
    {
        return $this->hasOne(TenantBed::class);
    }

    public function moveOutRequests()
    {
        return $this->hasMany(MoveOutRequest::class);
    }

    public function rentals()
    {
        return $this->hasOne(TenantRental::class);
    }

    public function payments()
    {
        return $this->hasMany(TenantPayment::class);
    }

    public function property()
    {
        return $this->belongsTo(Property::class);
    }
    public function duePayments()
    {
    return $this->hasMany(DuePayment::class);
    }

    public function users()
    {
    return $this->hasMany(User::class);
    }

    public function complaints()
    {
        return $this->hasMany(Complaint::class);
    }

    public function registrations()
    {
        return $this->hasMany(TenantRegistration::class);
    }

    public function getPhotoAttribute($value)
    {
        return $value ? 'https://api.srimahahostels.com/storage/' . $value : null;
    }

    public function getAadharAttribute($value)
    {
        return $value ? 'https://api.srimahahostels.com/storage/' . $value : null;
    }
}
