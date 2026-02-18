<?php

namespace App\Http\Controllers;

use App\Models\Property;
use Illuminate\Http\Request;

class ChargeDetailsController extends Controller
{
    public function store(Request $request, $propertyUuid)
    {
        $property = Property::where('uuid', $propertyUuid)->firstOrFail();

        $validatedData =  $request->validate([
            'charge_type' => 'nullable',
            'amount' => 'nullable',
            'repetition' => 'nullable',
            'grace_period' => 'nullable',
        ]);

        $charge = $property->charges()->create([
            'charge_type' => $validatedData['charge_type'],
            'amount' => $validatedData['amount'],
            'repetition' => $validatedData['repetition'],
            'grace_period' => $validatedData['grace_period'],
            'status' => 'active', // Default status
        ]);

        if ($property->status !== 'active') {
            $property->status = 'active';
            $property->save(); // Ensure status is saved in the database
        }

        return response()->json($charge, 201);
    }

    public function index($propertyUuid)
    {
        $property = Property::where('uuid', $propertyUuid)->firstOrFail();
        return response()->json($property->charges);
    }
}
