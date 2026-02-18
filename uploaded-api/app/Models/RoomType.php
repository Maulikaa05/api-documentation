<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class RoomType extends Model
{
    protected $fillable = ['property_id', 'name', 'price', 'capacity', 'is_bunker', 'lower_price', 'upper_price', 'lower_capacity', 'upper_capacity', 'one_month_rent_upper', 'daily_rent_upper', 'one_month_rent_lower', 'daily_rent_lower', 'advance', 'one_month_advance', 'one_month_advance_lower', 'one_month_advance_upper', 'daily_advance', 'daily_advance_lower', 'daily_advance_upper', 'advance_lower', 'advance_upper'];

    public function property(): BelongsTo
    {
        return $this->belongsTo(Property::class, 'property_id', 'id');
    }

    public function features(): BelongsToMany
    {
        return $this->belongsToMany(RoomFeature::class, 'room_type_features');
    }
}
