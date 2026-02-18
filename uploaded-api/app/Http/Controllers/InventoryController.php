<?php

namespace App\Http\Controllers;

use App\Models\Property;
use App\Models\Floor;
use App\Models\Room;
use App\Models\Bed;
use App\Models\RoomType;
use App\Models\TenantBed;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

class InventoryController extends Controller
{
    public function store(Request $request)
    {
        $propertyUuid = $request->route('uuid');
        $property = Property::where('uuid', $propertyUuid)->firstOrFail();

        $existingInventory = Floor::where('property_id', $property->id)->exists();
        if ($existingInventory) {
            return response()->json([
                'message' => 'Inventory already exists for this property.'
            ], 409);
        }

        $validated = $request->validate([
            'floors' => 'required|array',
            'floors.*.floor_number' => 'required|integer|min:1',
            'floors.*.rooms' => 'required|array|min:1',
            'floors.*.rooms.*.room_type_id' => 'required|exists:room_types,id'
        ]);

        DB::transaction(function () use ($validated, $property) {
            foreach ($validated['floors'] as $floorData) {
                $floor = Floor::create([
                    'property_id' => $property->id,
                    'floor_number' => $floorData['floor_number']
                ]);

                foreach ($floorData['rooms'] as $index => $roomData) {
                    $roomType = RoomType::findOrFail($roomData['room_type_id']);
                    $isAC = $roomType->features()->where('room_features.id', 11)->exists();

                    $room = Room::create([
                        'floor_id' => $floor->id,
                        'property_id' => $property->id,
                        'name' => strtoupper(substr($property->name, 0, 3)) . ' ' . $floor->floor_number . str_pad($index + 1, 2, '0', STR_PAD_LEFT),
                        'room_type_id' => $roomType->id,
                        'is_ac' => $isAC
                    ]);

                    if ($roomType->is_bunker) {
                        // Lower beds
                        for ($i = 0; $i < $roomType->lower_capacity; $i++) {
                            Bed::create([
                                'room_id' => $room->id,
                                'property_id' => $property->id,
                                'uuid' => Str::uuid(),
                                'name' => $room->name . ' B-L' . str_pad($i + 1, 2, '0', STR_PAD_LEFT),
                                'position' => 'lower',
                                'price' => $roomType->lower_price,
                                'one_month_rent' => $roomType->one_month_rent_lower,
                                'daily_rent' => $roomType->daily_rent_lower,
                                'advance' => $roomType->advance_lower, // or set a separate one if needed
                                'one_month_advance' => $roomType->one_month_advance_lower,
                                'daily_advance' => $roomType->daily_advance_lower,
                            ]);
                        }

                        // Upper beds
                        for ($i = 0; $i < $roomType->upper_capacity; $i++) {
                            Bed::create([
                                'room_id' => $room->id,
                                'property_id' => $property->id,
                                'uuid' => Str::uuid(),
                                'name' => $room->name . ' B-U' . str_pad($i + 1, 2, '0', STR_PAD_LEFT),
                                'position' => 'upper',
                                'price' => $roomType->upper_price,
                                'one_month_rent' => $roomType->one_month_rent_upper,
                                'daily_rent' => $roomType->daily_rent_upper,
                                'advance' => $roomType->advance_upper,
                                'one_month_advance' => $roomType->one_month_advance_upper,
                                'daily_advance' => $roomType->daily_advance_upper,
                            ]);
                        }
                    } else {
                        // Non-bunker beds
                        for ($i = 0; $i < $roomType->capacity; $i++) {
                            Bed::create([
                                'room_id' => $room->id,
                                'property_id' => $property->id,
                                'uuid' => Str::uuid(),
                                'name' => $room->name . ' B-' . str_pad($i + 1, 2, '0', STR_PAD_LEFT),
                                'position' => 'lower',
                                'price' => $roomType->price,
                                'one_month_rent' => $roomType->one_month_rent_lower,
                                'daily_rent' => $roomType->daily_rent_lower,
                                'advance' => $roomType->advance,
                                'one_month_advance' => $roomType->one_month_advance,
                                'daily_advance' => $roomType->daily_advance,
                            ]);
                        }
                    }
                }
            }
        });

        return response()->json([
            'message' => 'Inventory added successfully!',
            'property' => $property->load('floors.rooms.beds')
        ], 201);
    }

    public function updateRoomType(Request $request, $propertyId, $roomId)
    {
        $room = Room::where('id', $roomId)->firstOrFail();

        $validated = $request->validate([
            'room_type_id' => 'required|exists:room_types,id',
        ]);

        $newRoomTypeId = $validated['room_type_id'];

        // If room type is unchanged, skip update
        if ($room->room_type_id == $newRoomTypeId) {
            return response()->json(['message' => 'Room type is unchanged.'], 200);
        }

        DB::transaction(function () use ($room, $newRoomTypeId) {
            // Get all beds in the current room
            $currentBeds = $room->beds;

            // Remove tenants from all beds in the room
            foreach ($currentBeds as $bed) {
                // Update bed occupancy status to vacant
                $bed->update(['occupancy_status' => 'vacant']);

                // Remove tenant assignment by setting move_out_date in tenant_beds table
                TenantBed::where('bed_id', $bed->id)
                    ->whereNull('move_out_date')
                    ->update(['move_out_date' => now()]);
            }

            // Deactivate current room
            $room->update(['is_active' => false]);

            // Load necessary relations
            $floor = $room->floor;
            $property = $room->property;

            $newRoomType = RoomType::findOrFail($newRoomTypeId);
            $isAC = $newRoomType->features()->where('room_features.id', 11)->exists();

            // Create new room with same name and floor
            $newRoom = Room::create([
                'floor_id' => $floor->id,
                'property_id' => $property->id,
                'room_type_id' => $newRoomType->id,
                'name' => $room->name, // Same name as old room
                'is_active' => true,
                'is_ac' => $isAC
            ]);

            // Create beds based on new room type
            if ($newRoomType->is_bunker) {
                // Lower beds
                for ($i = 0; $i < $newRoomType->lower_capacity; $i++) {
                    Bed::create([
                        'room_id' => $newRoom->id,
                        'property_id' => $property->id,
                        'uuid' => Str::uuid(),
                        'name' => $newRoom->name . ' B-L' . str_pad($i + 1, 2, '0', STR_PAD_LEFT),
                        'position' => 'lower',
                        'price' => $newRoomType->lower_price,
                        'one_month_rent' => $newRoomType->one_month_rent_lower,
                        'daily_rent' => $newRoomType->daily_rent_lower,
                        'advance' => $newRoomType->advance_lower,
                        'one_month_advance' => $newRoomType->one_month_advance_lower,
                        'daily_advance' => $newRoomType->daily_advance_lower,
                    ]);
                }

                // Upper beds
                for ($i = 0; $i < $newRoomType->upper_capacity; $i++) {
                    Bed::create([
                        'room_id' => $newRoom->id,
                        'property_id' => $property->id,
                        'uuid' => Str::uuid(),
                        'name' => $newRoom->name . ' B-U' . str_pad($i + 1, 2, '0', STR_PAD_LEFT),
                        'position' => 'upper',
                        'price' => $newRoomType->upper_price,
                        'one_month_rent' => $newRoomType->one_month_rent_upper,
                        'daily_rent' => $newRoomType->daily_rent_upper,
                        'advance' => $newRoomType->advance_upper,
                        'one_month_advance' => $newRoomType->one_month_advance_upper,
                        'daily_advance' => $newRoomType->daily_advance_upper,
                    ]);
                }
            } else {
                // Non-bunker beds
                for ($i = 0; $i < $newRoomType->capacity; $i++) {
                    Bed::create([
                        'room_id' => $newRoom->id,
                        'property_id' => $property->id,
                        'uuid' => Str::uuid(),
                        'name' => $newRoom->name . ' B-' . str_pad($i + 1, 2, '0', STR_PAD_LEFT),
                        'position' => 'lower',
                        'price' => $newRoomType->price,
                        'one_month_rent' => $newRoomType->one_month_rent_lower,
                        'daily_rent' => $newRoomType->daily_rent_lower,
                        'advance' => $newRoomType->advance,
                        'one_month_advance' => $newRoomType->one_month_advance,
                        'daily_advance' => $newRoomType->daily_advance,
                    ]);
                }
            }
        });

        return response()->json([
            'message' => 'Room type updated successfully. Tenants removed and new room with beds created.',
        ], 200);
    }


    public function BedList(Request $request)
    {
        $propertyUuid = $request->route('uuid');
        $property = Property::where('uuid', $propertyUuid)->firstOrFail()
            ->load([
                'floors.rooms' => function ($query) {
                    $query->where('is_active', true);
                },
                'floors.rooms.beds.tenantBeds.tenant',
                'floors.rooms.roomType.features'
            ]);

        $transformedFloors = $property->floors->map(function ($floor) {
            return [
                'id' => $floor->id,
                'floor_number' => $floor->floor_number,
                'rooms' => $floor->rooms->filter(function ($room) {
                    return $room->is_active;
                })->map(function ($room) {
                    return [
                        'id' => $room->id,
                        'name' => $room->name,
                        'is_active' => $room->is_active,
                        'room_type' => [
                            'name' => $room->roomType->name ?? null,
                            'features' => $room->roomType->features ?? [],
                        ],
                        'beds' => $room->beds->map(function ($bed) {
                            $moveInRequest = $bed->moveInRequests()->where('status', 'booked')->latest()->first();
                            $moveOutRequest = $bed->moveOutRequests()->where('status', 'pending')->latest()->first();

                            $status = $bed->occupancy_status;
                            if (isset($moveInRequest)) {
                                $status = "MOVE IN";
                            }
                            if (isset($moveOutRequest)) {
                                $status = "MOVE OUT";
                            }
                            $bed->occupancy_status = $status;

                            // Add tenant information only if there is no move_out_date
                            $tenantInfo = null;
                            $currentTenantBed = $bed->tenantBeds()->whereNull('move_out_date')->first();
                            if ($currentTenantBed && $currentTenantBed->tenant) {
                                $tenantInfo = [
                                    'id' => $currentTenantBed->tenant->id,
                                    'name' => $currentTenantBed->tenant->name,
                                    'mobile' => $currentTenantBed->tenant->mobile,
                                    'email' => $currentTenantBed->tenant->email,
                                    'gender' => $currentTenantBed->tenant->gender,
                                    'occupation' => $currentTenantBed->tenant->occupation,
                                ];
                            }
                            $bed->tenant_info = $tenantInfo;

                            // Add move request details
                            $bed->move_in_request = $moveInRequest;
                            $bed->move_out_request = $moveOutRequest;

                            return $bed;
                        })
                    ];
                }),
            ];
        });

        return response()->json([
            'property' => [
                'id' => $property->id,
                'uuid' => $property->uuid,
                'name' => $property->name,
                'branch' => $property->branch,
                'floors' => $transformedFloors,
            ],
        ], 200);
    }


    public function BedView(Request $request)
    {
        $bedId = $request->route('bed_id');

        try {
            $bed = Bed::where('id', $bedId)->firstOrFail();

            $moveInRequest = $bed->moveInRequests()->latest()->first();
            $moveOutRequest = $bed->moveOutRequests()->latest()->first();

            $status = 'vacant';
            if ($moveInRequest) {
                $status = 'movein';
            } elseif ($moveOutRequest) {
                $status = 'moveout';
            } elseif ($bed->occupancy_status === 'OCCUPIED') {
                $status = 'occupied';
            }

            return response()->json([
                'bed' => $bed,
                'status' => $status,
                'movein_or_booked' => $moveInRequest,
                'moveout' => $moveOutRequest,
            ], 200);
        } catch (\Exception $e) {
            return response()->json([
                'error' => 'Bed not found or an error occurred.',
                'message' => $e->getMessage(),
            ], 404);
        }
    }

    public function updateBedStatus(Request $request, $bedId)
    {
        try {
            $bed = Bed::findOrFail($bedId);

            $validated = $request->validate([
                'occupancy_status' => 'required|string|in:VACANT,OCCUPIED,BOOKED,MOVE IN,MOVE OUT,CANCELLED'
            ]);

            $oldStatus = $bed->occupancy_status;
            $bed->update(['occupancy_status' => $validated['occupancy_status']]);

            // If changing from MOVE IN/MOVE OUT to CANCELLED, also update related move requests
            if (($oldStatus === 'MOVE IN' || $oldStatus === 'MOVE OUT') && $validated['occupancy_status'] === 'CANCELLED') {
                // Update move-in requests
                DB::table('move_in_requests')
                    ->where('bed_id', $bedId)
                    ->where('status', 'pending')
                    ->update(['status' => 'cancelled']);

                // Update move-out requests
                DB::table('move_out_requests')
                    ->where('bed_id', $bedId)
                    ->where('status', 'pending')
                    ->update(['status' => 'cancelled']);
            }

            return response()->json([
                'status' => 'success',
                'message' => 'Bed status updated successfully',
                'data' => $bed->fresh()
            ]);

        } catch (\Exception $e) {
            return response()->json([
                'status' => 'error',
                'message' => 'Failed to update bed status: ' . $e->getMessage()
            ], 500);
        }
    }
}
