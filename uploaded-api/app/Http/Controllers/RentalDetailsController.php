<?php
namespace App\Http\Controllers;

use App\Models\Property;
use App\Models\RentalDetail;
use Illuminate\Http\Request;

class RentalDetailsController extends Controller
{
    public function storeOrUpdate(Request $request)
    {

        $propertyUuid  = $request->route('uuid');

        $property = Property::where('uuid', $propertyUuid)->firstOrFail();


        $request->validate([
            'rental_cycle' => 'required|string',
            'grace_period' => 'required|integer',
            'late_payment_fine' => 'required|boolean',
            'fine_amount' => 'nullable|numeric',
        ]);

        $rental = RentalDetail::updateOrCreate(
            ['property_id' => $property->id],
            $request->all()
        );

        return response()->json($rental, 201);
    }

    public function show($propertyUuid)
    {
        $property = Property::where('uuid', $propertyUuid)->firstOrFail();
        return response()->json($property->rental);
    }
}
