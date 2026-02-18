<?php

namespace App\Http\Controllers;

use App\Models\Property;
use App\Models\RoomOption;
use App\Models\RoomType;
use Illuminate\Http\Request;

class RoomOptionController extends Controller
{
    public function storeOrUpdate(Request $request, $roomTypeId)
    {

        $request->validate([
            'security_deposit' => 'required|integer',
            'agreement_duration' => 'required|integer',
            'lockin_period' => 'required|integer',
            'notice_period' => 'required|integer',
        ]);
        $propertyId = $request->route('uuid');

        $property = Property::where('uuid', $propertyId)->firstOrFail();

        $roomOption = RoomOption::updateOrCreate(
            ['property_id' => $property->id], // Finds existing record by room_type_id
            [
                'security_deposit' => $request->security_deposit,
                'agreement_duration' => $request->agreement_duration,
                'lockin_period' => $request->lockin_period,
                'notice_period' => $request->notice_period,
            ]
        );

        return response()->json($roomOption, 201);
    }

    public function showOption(Request $request)
    {
        $propertyId = $request->route('uuid');
        $property = Property::where('uuid',$propertyId)->firstOrFail();
        return response()->json($property->option);
    }
}
