<?php

namespace App\Http\Controllers;

use App\Models\Property;
use App\Models\Room;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;

class RoomController extends Controller
{
    /**
     * Get all rooms for a specific property with their details
     *
     * @param Request $request
     * @param string $uuid
     * @return JsonResponse
     */
    public function list(Request $request, string $uuid): JsonResponse
    {
        $property = Property::where('uuid', $uuid)->firstOrFail();

        $rooms = $property->rooms()
            ->where('is_active', true)
            ->with(['roomType.features', 'beds', 'floor'])
            ->get()
            ->map(function ($room) {
                return [
                    'id' => $room->id,
                    'uuid' => $room->uuid,
                    'name' => $room->name,
                    'is_active' => $room->is_active,
                    'floor' => [
                        'id' => $room->floor->id,
                        'floor_number' => $room->floor->floor_number
                    ],
                    'room_type' => [
                        'id' => $room->roomType->id,
                        'name' => $room->roomType->name,
                        'price' => $room->roomType->price,
                        'capacity' => $room->roomType->capacity,
                        'is_bunker' => $room->roomType->is_bunker,
                        'lower_price' => $room->roomType->lower_price,
                        'upper_price' => $room->roomType->upper_price,
                        'features' => $room->roomType->features->map(function ($feature) {
                            return [
                                'id' => $feature->id,
                                'name' => $feature->name
                            ];
                        })
                    ],
                    'beds' => $room->beds->map(function ($bed) {
                        return [
                            'id' => $bed->id,
                            'uuid' => $bed->uuid,
                            'name' => $bed->name,
                            'position' => $bed->position,
                            'price' => $bed->price,
                            'one_month_rent' => $bed->one_month_rent,
                            'daily_rent' => $bed->daily_rent,
                            'advance' => $bed->advance,
                            'is_occupied' => $bed->occupancy_status === 'OCCUPIED'
                        ];
                    })
                ];
            });

        return response()->json([
            'property' => [
                'id' => $property->id,
                'uuid' => $property->uuid,
                'name' => $property->name
            ],
            'rooms' => $rooms
        ]);
    }

    /**
     * Get a specific room's details
     *
     * @param Request $request
     * @param string $uuid
     * @param string $roomUuid
     * @return JsonResponse
     */
    public function show(Request $request, string $uuid, string $roomUuid): JsonResponse
    {
        $property = Property::where('uuid', $uuid)->firstOrFail();

        $room = $property->rooms()
            ->where('uuid', $roomUuid)
            ->with(['roomType.features', 'beds', 'floor'])
            ->firstOrFail();

        $roomData = [
            'id' => $room->id,
            'uuid' => $room->uuid,
            'name' => $room->name,
            'is_active' => $room->is_active,
            'floor' => [
                'id' => $room->floor->id,
                'floor_number' => $room->floor->floor_number
            ],
            'room_type' => [
                'id' => $room->roomType->id,
                'name' => $room->roomType->name,
                'price' => $room->roomType->price,
                'capacity' => $room->roomType->capacity,
                'is_bunker' => $room->roomType->is_bunker,
                'lower_price' => $room->roomType->lower_price,
                'upper_price' => $room->roomType->upper_price,
                'features' => $room->roomType->features->map(function ($feature) {
                    return [
                        'id' => $feature->id,
                        'name' => $feature->name
                    ];
                })
            ],
            'beds' => $room->beds->map(function ($bed) {
                return [
                    'id' => $bed->id,
                    'uuid' => $bed->uuid,
                    'name' => $bed->name,
                    'position' => $bed->position,
                    'price' => $bed->price,
                    'one_month_rent' => $bed->one_month_rent,
                    'daily_rent' => $bed->daily_rent,
                    'advance' => $bed->advance,
                    'is_occupied' => $bed->occupancy_status === 'occupied'
                ];
            })
        ];

        return response()->json($roomData);
    }

    /**
     * Deactivate a room (only if no beds are occupied)
     *
     * @param Request $request
     * @param string $uuid
     * @param int $roomId
     * @return JsonResponse
     */
    public function destroy(Request $request, string $uuid, int $roomId): JsonResponse
    {
        try {
            $property = Property::where('uuid', $uuid)->firstOrFail();

            $room = $property->rooms()
                ->where('id', $roomId)
                ->with('beds')
                ->firstOrFail();

            // Check if any beds in the room are occupied
            $occupiedBeds = $room->beds()->where('occupancy_status', 'OCCUPIED')->count();

            if ($occupiedBeds > 0) {
                return response()->json([
                    'success' => false,
                    'message' => 'Cannot delete room with occupied beds',
                    'error' => "This room has {$occupiedBeds} occupied bed(s). Please move out all tenants before deleting the room."
                ], 422);
            }

            // Set is_active to false instead of soft delete
            $room->is_active = false;
            $room->save();

            return response()->json([
                'success' => true,
                'message' => 'Room deleted successfully',
                'data' => [
                    'room_id' => $room->id,
                    'room_name' => $room->name
                ]
            ]);

        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to delete room',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Restore a deactivated room
     *
     * @param Request $request
     * @param string $uuid
     * @param int $roomId
     * @return JsonResponse
     */
    public function restore(Request $request, string $uuid, int $roomId): JsonResponse
    {
        try {
            $property = Property::where('uuid', $uuid)->firstOrFail();

            $room = $property->rooms()
                ->where('id', $roomId)
                ->where('is_active', false)
                ->firstOrFail();

            $room->is_active = true;
            $room->save();

            return response()->json([
                'success' => true,
                'message' => 'Room restored successfully',
                'data' => [
                    'room_id' => $room->id,
                    'room_name' => $room->name
                ]
            ]);

        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to restore room',
                'error' => $e->getMessage()
            ], 500);
        }
    }
}
