<?php

namespace App\Http\Controllers;

use App\Models\Property;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class RoomTypeController extends Controller
{
    public function store(Request $request, $uuid)
    {
        $property = Property::where('uuid', $uuid)->firstOrFail();

        $validated = $request->validate([
            'room_types' => 'required|array',
            'room_types.*.name' => 'required|string|max:255',
            'room_types.*.is_bunker' => 'nullable|boolean',
            'room_types.*.price' => 'nullable|numeric|min:0',
            'room_types.*.lower_price' => 'required|numeric|min:0',
            'room_types.*.upper_price' => 'required|numeric|min:0',
            'room_types.*.lower_capacity' => 'required|integer|min:0',
            'room_types.*.upper_capacity' => 'required|integer|min:0',
            'room_types.*.one_month_rent_lower' => 'nullable|numeric|min:0',
            'room_types.*.daily_rent_lower' => 'nullable|numeric|min:0',
            'room_types.*.one_month_rent' => 'nullable|numeric|min:0',
            'room_types.*.daily_rent' => 'nullable|numeric|min:0',
            'room_types.*.one_month_rent_upper' => 'nullable|numeric|min:0',
            'room_types.*.daily_rent_upper' => 'nullable|numeric|min:0',
            'room_types.*.advance' => 'nullable|numeric|min:0',
            'room_types.*.one_month_advance' => 'nullable|numeric|min:0',
            'room_types.*.one_month_advance_lower' => 'nullable|numeric|min:0',
            'room_types.*.one_month_advance_upper' => 'nullable|numeric|min:0',
            'room_types.*.daily_advance' => 'nullable|numeric|min:0',
            'room_types.*.daily_advance_lower' => 'nullable|numeric|min:0',
            'room_types.*.daily_advance_upper' => 'nullable|numeric|min:0',
            'room_types.*.features' => 'nullable|array',
            'room_types.*.features.*' => 'exists:room_features,id',
            'room_types.*.capacity' => 'required|integer|min:0',
            'room_types.*.advance_upper' => 'nullable|numeric|min:0',
            'room_types.*.advance_lower' => 'nullable|numeric|min:0',
        ]);


        $createdRoomTypes = [];

        foreach ($validated['room_types'] as $roomTypeData) {
            $roomType = $property->roomTypes()->create([
                'property_id'           => $property->id,
                'name'                  => $roomTypeData['name'],
                'is_bunker'             => $roomTypeData['is_bunker'] ?? false,
                'price'                 => $roomTypeData['price'] ?? $roomTypeData['lower_price'],
                'lower_price'           => $roomTypeData['lower_price'],
                'upper_price'           => $roomTypeData['upper_price'],
                'lower_capacity'        => $roomTypeData['lower_capacity'],
                'upper_capacity'        => $roomTypeData['upper_capacity'],
                'one_month_rent_lower'  => $roomTypeData['one_month_rent_lower'] == 0 ? $roomTypeData['one_month_rent'] : $roomTypeData['one_month_rent_lower'],
                'daily_rent_lower'      => $roomTypeData['daily_rent_lower'] == 0 ? $roomTypeData['daily_rent'] : $roomTypeData['daily_rent_lower'],
                'one_month_rent_upper'  => $roomTypeData['one_month_rent_upper'] ?? null,
                'daily_rent_upper'      => $roomTypeData['daily_rent_upper'] ?? null,
                'advance'               => $roomTypeData['advance'] ?? null,
                'capacity'             => $roomTypeData['capacity'],
                'one_month_advance'     => $roomTypeData['one_month_advance'] ?? null,
                'one_month_advance_lower' => $roomTypeData['one_month_advance_lower'] ?? null,
                'one_month_advance_upper' => $roomTypeData['one_month_advance_upper'] ?? null,
                'daily_advance'         => $roomTypeData['daily_advance'] ?? null,
                'daily_advance_lower'   => $roomTypeData['daily_advance_lower'] ?? null,
                'daily_advance_upper'   => $roomTypeData['daily_advance_upper'] ?? null,
                'advance_upper'         => $roomTypeData['advance_upper'] ?? null,
                'advance_lower'         => $roomTypeData['advance_lower'] ?? null,
            ]);

            if (!empty($roomTypeData['features'])) {
                $roomType->features()->sync($roomTypeData['features']);
            }

            $createdRoomTypes[] = $roomType->load('features');
        }

        return response()->json($createdRoomTypes, 201);
    }

    public function update(Request $request, $uuid, $roomTypeUuid)
    {
        DB::beginTransaction();

        try {
            $property = Property::where('uuid', $uuid)->firstOrFail();
            $roomType = $property->roomTypes()->where('id', $roomTypeUuid)->firstOrFail();

            $validated = $request->validate([
                'name' => 'required|string|max:255',
                'price' => 'nullable|numeric|min:0',
                'lower_price' => 'required|numeric|min:0',
                'upper_price' => 'required|numeric|min:0',
                'one_month_rent_lower' => 'nullable|numeric|min:0',
                'daily_rent_lower' => 'nullable|numeric|min:0',
                'one_month_rent_upper' => 'nullable|numeric|min:0',
                'daily_rent_upper' => 'nullable|numeric|min:0',
                'advance' => 'nullable|numeric|min:0',
                'features' => 'nullable|array',
                'features.*' => 'exists:room_features,id',
                'one_month_advance' => 'nullable|numeric|min:0',
                'one_month_advance_lower' => 'nullable|numeric|min:0',
                'one_month_advance_upper' => 'nullable|numeric|min:0',
                'daily_advance' => 'nullable|numeric|min:0',
                'daily_advance_lower' => 'nullable|numeric|min:0',
                'daily_advance_upper' => 'nullable|numeric|min:0',
                'advance_upper' => 'nullable|numeric|min:0',
                'advance_lower' => 'nullable|numeric|min:0',
            ]);

            $roomType->update([
                'name' => $validated['name'],
                'price' => $validated['price'] ?? $validated['lower_price'],
                'lower_price' => $validated['lower_price'],
                'upper_price' => $validated['upper_price'],
                'one_month_rent_lower' => $validated['one_month_rent_lower'] ?? null,
                'daily_rent_lower' => $validated['daily_rent_lower'] ?? null,
                'one_month_rent_upper' => $validated['one_month_rent_upper'] ?? null,
                'daily_rent_upper' => $validated['daily_rent_upper'] ?? null,
                'advance' => $validated['advance'] ?? null,
                'one_month_advance' => $validated['one_month_advance'] ?? null,
                'one_month_advance_lower' => $validated['one_month_advance_lower'] ?? null,
                'one_month_advance_upper' => $validated['one_month_advance_upper'] ?? null,
                'daily_advance' => $validated['daily_advance'] ?? null,
                'daily_advance_lower' => $validated['daily_advance_lower'] ?? null,
                'daily_advance_upper' => $validated['daily_advance_upper'] ?? null,
                'advance_upper' => $validated['advance_upper'] ?? null,
                'advance_lower' => $validated['advance_lower'] ?? null,
            ]);

            if (isset($validated['features'])) {
                $roomType->features()->sync($validated['features']);
            }

            // Update beds and tenant rents
            $rooms = $property->rooms()->where('room_type_id', $roomType->id)->get();

            foreach ($rooms as $room) {
                foreach ($room->beds as $bed) {
                    // Determine rates based on position and bunker config
                    if ($roomType->is_bunker) {
                        if ($bed->position === 'lower') {
                            $bed->update([
                                'price' => $roomType->lower_price,
                                'one_month_rent' => $roomType->one_month_rent_lower,
                                'daily_rent' => $roomType->daily_rent_lower,
                                'advance' => $roomType->advance_lower,
                                'one_month_advance' => $roomType->one_month_advance_lower,
                                'daily_advance' => $roomType->daily_advance_lower,
                            ]);
                        } elseif ($bed->position === 'upper') {
                            $bed->update([
                                'price' => $roomType->upper_price,
                                'one_month_rent' => $roomType->one_month_rent_upper,
                                'daily_rent' => $roomType->daily_rent_upper,
                                'advance' => $roomType->advance_upper,
                                'one_month_advance' => $roomType->one_month_advance_upper,
                                'daily_advance' => $roomType->daily_advance_upper,
                            ]);
                        }
                    } else {
                        $bed->update([
                            'price' => $roomType->price,
                            'one_month_rent' => $roomType->one_month_rent_lower,
                            'daily_rent' => $roomType->daily_rent_lower,
                            'advance' => $roomType->advance,
                            'one_month_advance' => $roomType->one_month_advance,
                            'daily_advance' => $roomType->daily_advance,
                        ]);
                    }

                    // ✅ Update tenant rental if bed is assigned
                    $tenantBed = \App\Models\TenantBed::where('bed_id', $bed->id)->first();

                    if ($tenantBed) {
                        $tenantRental = \App\Models\TenantRental::where('tenant_id', $tenantBed->tenant_id)->first();

                        if ($tenantRental) {
                            $updatedRent = $tenantRental->rental_type === 'monthly'
                                ? $bed->one_month_rent
                                : $bed->daily_rent;

                            $tenantRental->update(['rent' => $updatedRent]);
                        }
                    }
                }
            }

            DB::commit();

            return response()->json($roomType->load('features'), 200);

        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json([
                'error' => 'Room type update failed',
                'message' => $e->getMessage()
            ], 500);
        }
    }

    public function destroy($uuid, $roomTypeUuid)
    {
        $property = Property::where('uuid', $uuid)->firstOrFail();
        $roomType = $property->roomTypes()->where('uuid', $roomTypeUuid)->firstOrFail();

        $roomType->features()->detach();
        $roomType->delete();

        return response()->json(['message' => 'Room type deleted successfully.'], 200);
    }

    public function show($uuid, $roomTypeId)
    {
        $property = Property::where('uuid', $uuid)->firstOrFail();
        $roomType = $property->roomTypes()->with('features')->where('id', $roomTypeId)->firstOrFail();

        return response()->json($roomType, 200);
    }

    public function list($uuid)
    {
        $property = Property::where('uuid', $uuid)->firstOrFail();
        return response()->json($property->roomTypes()->with('features')->get(), 200);
    }
}
