<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Meter;
use App\Models\MeterRoomConnection;
use App\Models\Property;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

class MeterController extends Controller
{
    /**
     * Display a listing of meters for a property.
     */
    public function index(Request $request, $propertyUuid): JsonResponse
    {
        try {
            $property = Property::where('uuid', $propertyUuid)->firstOrFail();

            $meters = Meter::forProperty($property->id)
                ->with(['submeters', 'connectedRooms.room'])
                ->active()
                ->get();

            return response()->json([
                'success' => true,
                'message' => 'Meters retrieved successfully',
                'data' => [
                    'meters' => $meters,
                    'property' => $property
                ]
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to retrieve meters',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Store a newly created meter.
     */
    public function store(Request $request, $propertyUuid): JsonResponse
    {
        try {
            $property = Property::where('uuid', $propertyUuid)->firstOrFail();

            $validator = Validator::make($request->all(), [
                'name' => 'required|string|max:255',
                'location' => 'nullable|string|max:255',
                'meter_number' => 'required|string|max:255|unique:meters,meter_number',
                'description' => 'nullable|string',
                'status' => 'nullable|in:active,inactive,maintenance',
                'metadata' => 'nullable|array'
            ]);

            if ($validator->fails()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Validation failed',
                    'errors' => $validator->errors()
                ], 422);
            }

            $meter = Meter::create([
                'uuid' => Str::uuid(),
                'property_id' => $property->id,
                'name' => $request->name,
                'location' => $request->location,
                'meter_number' => $request->meter_number,
                'description' => $request->description,
                'status' => $request->status ?? 'active',
                'metadata' => $request->metadata
            ]);

            $meter->load(['submeters', 'connectedRooms.room']);

            return response()->json([
                'success' => true,
                'message' => 'Meter created successfully',
                'data' => [
                    'meter' => $meter
                ]
            ], 201);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to create meter',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Display the specified meter.
     */
    /**
     * Display the specified meter.
     */
    public function show($propertyUuid, $meterUuid = null): JsonResponse
    {
        // Handle cases where $propertyUuid might be the meterUuid (if route doesn't have property prefix)
        // But for 'show', it's only defined in the nested route in api.php provided.
        // Nested: show($propertyUuid, $meterUuid)

        $id = $meterUuid ?? $propertyUuid;

        try {
            $meter = Meter::where('uuid', $id)
                ->with(['property', 'submeters', 'connectedRooms.room', 'readings'])
                ->firstOrFail();

            return response()->json([
                'success' => true,
                'message' => 'Meter retrieved successfully',
                'data' => [
                    'meter' => $meter
                ]
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Meter not found',
                'error' => $e->getMessage()
            ], 404);
        }
    }

    /**
     * Update the specified meter.
     */
    public function update(Request $request, $propertyUuid, $meterUuid = null): JsonResponse
    {
        // Nested: update(Request, propertyUuid, meterUuid)
        $id = $meterUuid ?? $propertyUuid;

        try {
            $meter = Meter::where('uuid', $id)->firstOrFail();

            $validator = Validator::make($request->all(), [
                'name' => 'sometimes|required|string|max:255',
                'location' => 'nullable|string|max:255',
                'meter_number' => 'sometimes|required|string|max:255|unique:meters,meter_number,' . $meter->id,
                'description' => 'nullable|string',
                'status' => 'nullable|in:active,inactive,maintenance',
                'metadata' => 'nullable|array'
            ]);

            if ($validator->fails()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Validation failed',
                    'errors' => $validator->errors()
                ], 422);
            }

            $meter->update($request->only([
                'name',
                'location',
                'meter_number',
                'description',
                'status',
                'metadata'
            ]));

            $meter->load(['submeters', 'connectedRooms.room']);

            return response()->json([
                'success' => true,
                'message' => 'Meter updated successfully',
                'data' => [
                    'meter' => $meter
                ]
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to update meter',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Remove the specified meter.
     */
    public function destroy($propertyUuid, $meterUuid = null): JsonResponse
    {
        $id = $meterUuid ?? $propertyUuid;

        try {
            $meter = Meter::where('uuid', $id)->firstOrFail();

            // Check if meter has active submeters
            if ($meter->submeters()->active()->exists()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Cannot delete meter with active submeters'
                ], 400);
            }

            // Check if meter has active connected rooms
            if ($meter->connectedRooms()->where('is_active', true)->exists()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Cannot delete meter because it is connected to one or more rooms'
                ], 400);
            }

            $meter->delete();

            return response()->json([
                'success' => true,
                'message' => 'Meter deleted successfully'
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to delete meter',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Connect rooms to the meter.
     */
    public function connectRooms(Request $request, $propertyUuid, $meterUuid = null): JsonResponse
    {
        // Support both nested and direct routes
        $id = $meterUuid ?? $propertyUuid;

        try {
            $meter = Meter::where('uuid', $id)->firstOrFail();

            $validator = Validator::make($request->all(), [
                'room_ids' => 'required|array',
                'room_ids.*' => 'exists:rooms,id'
            ]);

            if ($validator->fails()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Validation failed',
                    'errors' => $validator->errors()
                ], 422);
            }

            $roomIds = $request->room_ids;
            $now = now();

            // Process each room: reactivate existing connections or create new ones
            foreach ($roomIds as $roomId) {
                $existingConnection = MeterRoomConnection::where('meterable_id', $meter->id)
                    ->where('meterable_type', Meter::class)
                    ->where('room_id', $roomId)
                    ->first();

                if ($existingConnection) {
                    // Reactivate existing connection (even if it was inactive)
                    $existingConnection->update([
                        'is_active' => true,
                        'connected_at' => $now,
                        'disconnected_at' => null,
                        'updated_at' => $now
                    ]);
                } else {
                    // Create new connection
                    MeterRoomConnection::create([
                        'uuid' => Str::uuid(),
                        'meterable_id' => $meter->id,
                        'meterable_type' => Meter::class,
                        'room_id' => $roomId,
                        'connection_type' => 'main_meter',
                        'is_active' => true,
                        'connected_at' => $now
                    ]);
                }
            }

            // Deactivate connections for rooms that are NOT in the new list
            $meter->roomConnections()
                ->whereNotIn('room_id', $roomIds)
                ->update(['is_active' => false, 'disconnected_at' => $now]);

            $meter->load(['connectedRooms.room']);

            return response()->json([
                'success' => true,
                'message' => 'Rooms connected successfully',
                'data' => [
                    'meter' => $meter,
                    'connected_rooms_count' => count($roomIds)
                ]
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to connect rooms',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Get connected rooms for the meter.
     */
    public function getConnectedRooms($propertyUuid, $meterUuid = null): JsonResponse
    {
        $id = $meterUuid ?? $propertyUuid;

        try {
            $meter = Meter::where('uuid', $id)->firstOrFail();

            $connectedRooms = $meter->connectedRooms()
                ->with('room')
                ->get();

            return response()->json([
                'success' => true,
                'message' => 'Connected rooms retrieved successfully',
                'data' => [
                    'rooms' => $connectedRooms
                ]
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to retrieve connected rooms',
                'error' => $e->getMessage()
            ], 500);
        }
    }
}
