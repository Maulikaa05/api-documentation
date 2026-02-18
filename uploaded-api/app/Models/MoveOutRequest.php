<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class MoveoutRequest extends Model
{
    protected $fillable = [
        'bed_id',
        'tenant_id',
        'moveout_date',
        'status',
        'property_id',
        'moveout_reason',
    ];

    public function bed()
    {
        return $this->belongsTo(Bed::class);
    }

    public function tenant()
    {
        return $this->belongsTo(Tenant::class);
    }

    public function property()
    {
        return $this->belongsTo(Property::class);
    }
}
