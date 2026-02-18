<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class DailyMeterReading extends Model
{
    use HasFactory;

    protected $fillable = [
        'uuid',
        'property_id',
        'meter_id',
        'submeter_id',
        'reading_date',
        'current_reading',
        'previous_reading',
        'units_consumed',
        'rate_per_unit',
        'total_amount',
        'ac_units',
        'non_ac_units',
        'ac_amount',
        'non_ac_amount',
        'status',
        'entered_by',
        'notes',
    ];

    protected $casts = [
        'reading_date' => 'date',
        'current_reading' => 'decimal:2',
        'previous_reading' => 'decimal:2',
        'units_consumed' => 'decimal:2',
        'rate_per_unit' => 'decimal:2',
        'total_amount' => 'decimal:2',
        'ac_units' => 'decimal:2',
        'non_ac_units' => 'decimal:2',
        'ac_amount' => 'decimal:2',
        'non_ac_amount' => 'decimal:2',
    ];

    protected static function boot()
    {
        parent::boot();

        static::creating(function ($reading) {
            if (empty($reading->uuid)) {
                $reading->uuid = \Str::uuid();
            }
        });
    }

    /**
     * Get the property that owns the reading.
     */
    public function property(): BelongsTo
    {
        return $this->belongsTo(Property::class);
    }

    /**
     * Get the meter for this reading.
     */
    public function meter(): BelongsTo
    {
        return $this->belongsTo(Meter::class);
    }

    /**
     * Get the submeter for this reading.
     */
    public function submeter(): BelongsTo
    {
        return $this->belongsTo(Submeter::class);
    }

    /**
     * Get the user who entered this reading.
     */
    public function enteredBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'entered_by');
    }

    /**
     * Get the electricity billings for this reading.
     */
    public function electricityBillings(): HasMany
    {
        return $this->hasMany(ElectricityBilling::class, 'daily_reading_id');
    }

    /**
     * Scope for processed readings.
     */
    public function scopeProcessed($query)
    {
        return $query->where('status', 'processed');
    }

    /**
     * Scope for pending readings.
     */
    public function scopePending($query)
    {
        return $query->where('status', 'pending');
    }

    /**
     * Scope for readings by date.
     */
    public function scopeForDate($query, $date)
    {
        return $query->where('reading_date', $date);
    }

    /**
     * Scope for readings by property.
     */
    public function scopeForProperty($query, $propertyId)
    {
        return $query->where('property_id', $propertyId);
    }

    /**
     * Calculate units consumed.
     */
    public function calculateUnitsConsumed()
    {
        if ($this->previous_reading && $this->current_reading) {
            $this->units_consumed = $this->current_reading - $this->previous_reading;
            $this->total_amount = $this->units_consumed * $this->rate_per_unit;
        }
    }

    /**
     * Get the previous day's reading for the same meter.
     */
    public function getPreviousReading()
    {
        return static::where('meter_id', $this->meter_id)
            ->where('reading_date', '<', $this->reading_date)
            ->orderBy('reading_date', 'desc')
            ->first();
    }
}
