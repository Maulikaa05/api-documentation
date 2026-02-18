<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;

class MeterRoomConnection extends Model
{
    use HasFactory;

    protected $fillable = [
        'uuid',
        'meterable_id',
        'meterable_type',
        'room_id',
        'connection_type',
        'is_active',
        'connected_at',
        'disconnected_at',
        'notes',
    ];

    protected $casts = [
        'connected_at' => 'datetime',
        'disconnected_at' => 'datetime',
        'is_active' => 'boolean',
    ];

    protected static function boot()
    {
        parent::boot();

        static::creating(function ($connection) {
            if (empty($connection->uuid)) {
                $connection->uuid = \Str::uuid();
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
     * Get the room that is connected.
     */
    public function room(): BelongsTo
    {
        return $this->belongsTo(Room::class);
    }

    /**
     * Scope for active connections.
     */
    public function scopeActive($query)
    {
        return $query->where('is_active', true);
    }

    /**
     * Scope for connections by room.
     */
    public function scopeForRoom($query, $roomId)
    {
        return $query->where('room_id', $roomId);
    }

    /**
     * Scope for connections by meter type.
     */
    public function scopeByType($query, $type)
    {
        return $query->where('connection_type', $type);
    }

    /**
     * Disconnect the room from the meter.
     */
    public function disconnect()
    {
        $this->update([
            'is_active' => false,
            'disconnected_at' => now(),
        ]);
    }

    /**
     * Reconnect the room to the meter.
     */
    public function reconnect()
    {
        $this->update([
            'is_active' => true,
            'disconnected_at' => null,
        ]);
    }
}
