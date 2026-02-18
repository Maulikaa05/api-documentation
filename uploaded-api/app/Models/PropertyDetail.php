<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class PropertyDetail extends Model
{
    use HasFactory;

    protected $fillable = [
        'property_id',
        'occupant_gender',
        'best_suited',
    ];

    /**
     * Define the relationship with the Property model.
     */
    public function property()
    {
        return $this->belongsTo(Property::class);
    }
}
