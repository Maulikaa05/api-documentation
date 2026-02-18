<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class MovedOutHistory extends Model
{
    use HasFactory;

    protected $table = 'moved_out_history';

    protected $fillable = [
        'tenant_id',
        'bed_id',
        'property_id',
        'room_id',
        'move_in_date',
        'move_out_date',
        'reason'
    ];

    protected $casts = [
        'move_in_date' => 'date',
        'move_out_date' => 'date',
    ];

    public function tenant()
    {
        return $this->belongsTo(Tenant::class);
    }

    public function bed()
    {
        return $this->belongsTo(Bed::class);
    }

    public function property()
    {
        return $this->belongsTo(Property::class);
    }

    public function room()
    {
        return $this->belongsTo(Room::class);
    }
} 