<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RentalDetail extends Model
{
    protected $fillable = ['property_id', 'rental_cycle', 'grace_period', 'late_payment_fine', 'fine_amount'];

    public function property(): BelongsTo
    {
        return $this->belongsTo(Property::class);
    }
}
