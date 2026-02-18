<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Room extends Model
{
    use HasFactory;

    protected $fillable = ['floor_id', 'room_type_id', 'name', 'property_id', 'is_active', 'is_ac'];

    public function floor()
    {
        return $this->belongsTo(Floor::class);
    }

    public function roomType()
    {
        return $this->belongsTo(RoomType::class);
    }

    public function beds()
    {
        return $this->hasMany(Bed::class, 'room_id');
    }

    public function property()
    {
        return $this->belongsTo(Property::class);
    }

    /**
     * Check if the room has AC based on room type features
     */
    public function hasAC()
    {
        return $this->roomType()
            ->whereHas('features', function ($query) {
                $query->where('room_feature_id', 11);
            })
            ->exists();
    }

    /**
     * Scope for AC rooms
     */
    public function scopeWithAC($query)
    {
        return $query->where('is_ac', true);
    }

    /**
     * Scope for non-AC rooms
     */
    public function scopeWithoutAC($query)
    {
        return $query->where('is_ac', false);
    }
}
