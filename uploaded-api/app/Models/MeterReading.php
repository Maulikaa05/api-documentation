<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;

class MeterReading extends Model
{
    use HasFactory;

    protected $fillable = [
        'uuid',
        'meterable_id',
        'meterable_type',
        'reading',
        'previous_reading',
        'consumption',
        'reading_date',
        'reading_type',
        'notes',
        'recorded_by',
        'metadata',
    ];

    protected $casts = [
        'reading' => 'decimal:2',
        'previous_reading' => 'decimal:2',
        'consumption' => 'decimal:2',
        'reading_date' => 'date',
        'metadata' => 'array',
    ];

    protected static function boot()
    {
        parent::boot();

        static::creating(function ($reading) {
            if (empty($reading->uuid)) {
                $reading->uuid = \Str::uuid();
            }

            // Calculate consumption if previous reading is available
            if ($reading->previous_reading && $reading->reading) {
                $reading->consumption = $reading->reading - $reading->previous_reading;
            }
        });

        static::updating(function ($reading) {
            // Recalculate consumption if reading or previous reading changed
            if ($reading->isDirty(['reading', 'previous_reading']) && $reading->previous_reading && $reading->reading) {
                $reading->consumption = $reading->reading - $reading->previous_reading;
            }
        });
    }

    /**
     * Get the meterable model (Meter or Submeter).
     */
    public function meterable(): MorphTo
    {
        return $this->morphTo();
    }

    /**
     * Get the user who recorded the reading.
     */
    public function recordedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }

    /**
     * Scope for readings by date range.
     */
    public function scopeInDateRange($query, $startDate, $endDate)
    {
        return $query->whereBetween('reading_date', [$startDate, $endDate]);
    }

    /**
     * Scope for readings by type.
     */
    public function scopeByType($query, $type)
    {
        return $query->where('reading_type', $type);
    }

    /**
     * Scope for readings by meter.
     */
    public function scopeForMeter($query, $meterId, $meterType = 'App\\Models\\Meter')
    {
        return $query->where('meterable_id', $meterId)
                    ->where('meterable_type', $meterType);
    }

    /**
     * Get the previous reading for the same meter.
     */
    public function getPreviousReading()
    {
        return $this->meterable->readings()
            ->where('reading_date', '<', $this->reading_date)
            ->orderBy('reading_date', 'desc')
            ->first();
    }

    /**
     * Calculate total consumption for a meter in a period.
     */
    public static function calculateTotalConsumption($meterId, $meterType, $startDate, $endDate)
    {
        $readings = static::forMeter($meterId, $meterType)
            ->inDateRange($startDate, $endDate)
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
