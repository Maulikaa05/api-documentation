<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphMany;

class Submeter extends Model
{
    use HasFactory;

    protected $fillable = [
        'uuid',
        'property_id',
        'parent_meter_id',
        'name',
        'location',
        'meter_number',
        'description',
        'status',
        'last_reading',
        'last_reading_date',
        'metadata',
    ];

    protected $casts = [
        'metadata' => 'array',
        'last_reading' => 'decimal:2',
        'last_reading_date' => 'datetime',
    ];

    protected static function boot()
    {
        parent::boot();

        static::creating(function ($submeter) {
            if (empty($submeter->uuid)) {
                $submeter->uuid = \Str::uuid();
            }
        });
    }

    /**
     * Get the property that owns the submeter.
     */
    public function property(): BelongsTo
    {
        return $this->belongsTo(Property::class);
    }

    /**
     * Get the parent meter for the submeter.
     */
    public function parentMeter(): BelongsTo
    {
        return $this->belongsTo(Meter::class, 'parent_meter_id');
    }

    /**
     * Get the room connections for the submeter.
     */
    public function roomConnections(): MorphMany
    {
        return $this->morphMany(MeterRoomConnection::class, 'meterable');
    }

    /**
     * Get the connected rooms for the submeter.
     */
    public function connectedRooms()
    {
        return $this->roomConnections()
            ->where('is_active', true)
            ->with('room');
    }

    /**
     * Get the meter readings.
     */
    public function readings(): MorphMany
    {
        return $this->morphMany(MeterReading::class, 'meterable');
    }

    /**
     * Get the latest reading for the submeter.
     */
    public function latestReading()
    {
        return $this->readings()->latest('reading_date')->first();
    }

    /**
     * Scope for active submeters.
     */
    public function scopeActive($query)
    {
        return $query->where('status', 'active');
    }

    /**
     * Scope for submeters by property.
     */
    public function scopeForProperty($query, $propertyId)
    {
        return $query->where('property_id', $propertyId);
    }

    /**
     * Scope for submeters by parent meter.
     */
    public function scopeForParentMeter($query, $parentMeterId)
    {
        return $query->where('parent_meter_id', $parentMeterId);
    }

    /**
     * Get the total consumption for a date range.
     */
    public function getConsumptionForPeriod($startDate, $endDate)
    {
        $readings = $this->readings()
            ->whereBetween('reading_date', [$startDate, $endDate])
            ->orderBy('reading_date')
            ->get();

        if ($readings->count() < 2) {
            return 0;
        }

        $firstReading = $readings->first();
        $lastReading = $readings->last();

        return $lastReading->reading - $firstReading->reading;
    }
}
