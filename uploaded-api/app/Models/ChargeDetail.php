<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ChargeDetail extends Model
{
    protected $fillable = ['property_id', 'charge_type', 'amount', 'repetition', 'grace_period'];

    public function property(): BelongsTo
    {
        return $this->belongsTo(Property::class);
    }
}
