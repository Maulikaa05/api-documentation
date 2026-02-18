<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Complaint extends Model
{
    protected $fillable = [
        'complaint',
        'tenant_id',
        'property_id',
        'complaint_category',
        'remarks',
        'date',
        'status',
    ];

    protected $casts = [
        'date' => 'date',
    ];

    /**
     * Get the tenant that owns the complaint.
     */
    public function tenant(): BelongsTo
    {
        return $this->belongsTo(Tenant::class);
    }

    /**
     * Get the property that the complaint is about.
     */
    public function property(): BelongsTo
    {
        return $this->belongsTo(Property::class);
    }
}
