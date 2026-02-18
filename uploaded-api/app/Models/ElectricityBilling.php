<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class ElectricityBilling extends Model
{
    use HasFactory;

    protected $fillable = [
        'uuid',
        'property_id',
        'meter_id',
        'submeter_id',
        'tenant_id',
        'room_id',
        'daily_reading_id',
        'billing_date',
        'units_consumed',
        'rate_per_unit',
        'amount_per_tenant',
        'billing_type',
        'is_paid',
        'paid_at',
        'payment_notes',
    ];

    private const DECIMAL_PRECISION = 'decimal:2';

    protected $casts = [
        'billing_date' => 'date',
        'units_consumed' => self::DECIMAL_PRECISION,
        'rate_per_unit' => self::DECIMAL_PRECISION,
        'amount_per_tenant' => self::DECIMAL_PRECISION,
        'is_paid' => 'boolean',
        'paid_at' => 'datetime',
    ];

    protected static function boot()
    {
        parent::boot();

        static::creating(function ($billing) {
            if (empty($billing->uuid)) {
                $billing->uuid = Str::uuid();
            }
        });
    }

    /**
     * Get the property that owns the billing.
     */
    public function property(): BelongsTo
    {
        return $this->belongsTo(Property::class);
    }

    /**
     * Get the meter for this billing.
     */
    public function meter(): BelongsTo
    {
        return $this->belongsTo(Meter::class);
    }

    /**
     * Get the submeter for this billing.
     */
    public function submeter(): BelongsTo
    {
        return $this->belongsTo(Submeter::class);
    }

    /**
     * Get the tenant for this billing.
     */
    public function tenant(): BelongsTo
    {
        return $this->belongsTo(Tenant::class);
    }

    /**
     * Get the room for this billing.
     */
    public function room(): BelongsTo
    {
        return $this->belongsTo(Room::class);
    }

    /**
     * Get the daily reading for this billing.
     */
    public function dailyReading(): BelongsTo
    {
        return $this->belongsTo(DailyMeterReading::class, 'daily_reading_id');
    }

    /**
     * Scope for paid billings.
     */
    public function scopePaid($query)
    {
        return $query->where('is_paid', true);
    }

    /**
     * Scope for unpaid billings.
     */
    public function scopeUnpaid($query)
    {
        return $query->where('is_paid', false);
    }

    /**
     * Scope for billings by property.
     */
    public function scopeForProperty($query, $propertyId)
    {
        return $query->where('property_id', $propertyId);
    }

    /**
     * Scope for billings by date.
     */
    public function scopeForDate($query, $date)
    {
        return $query->where('billing_date', $date);
    }

    /**
     * Scope for AC room billings.
     */
    public function scopeACRoom($query)
    {
        return $query->where('billing_type', 'ac_room');
    }

    /**
     * Scope for main meter billings.
     */
    public function scopeMainMeter($query)
    {
        return $query->where('billing_type', 'main_meter');
    }

    /**
     * Scope for main meter AC billings.
     */
    public function scopeMainMeterAC($query)
    {
        return $query->where('billing_type', 'main_meter_ac');
    }

    /**
     * Scope for submeter AC billings.
     */
    public function scopeSubmeterAC($query)
    {
        return $query->where('billing_type', 'submeter_ac');
    }

    /**
     * Scope for submeter billings.
     */
    public function scopeSubmeter($query)
    {
        return $query->where('billing_type', 'submeter');
    }

    /**
     * Mark billing as paid.
     */
    public function markAsPaid($notes = null)
    {
        $this->update([
            'is_paid' => true,
            'paid_at' => now(),
            'payment_notes' => $notes,
        ]);
    }

    /**
     * Mark billing as unpaid.
     */
    public function markAsUnpaid()
    {
        $this->update([
            'is_paid' => false,
            'paid_at' => null,
            'payment_notes' => null,
        ]);
    }
}
