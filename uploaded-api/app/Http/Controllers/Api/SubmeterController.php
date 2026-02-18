<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Submeter;
use App\Models\Property;
use App\Models\Meter;
use App\Models\MeterRoomConnection;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

class SubmeterController extends Controller
{
    /**
     * Display a listing of submeters for a property.
     */
    public function index(Request $request, $propertyUuid): JsonResponse
    {
        try {
            $property = Property::where('uuid', $propertyUuid)->firstOrFail();

            $submeters = Submeter::forProperty($property->id)
                ->with(['parentMeter', 'connectedRooms.room'])
                ->active()
                ->get();

            return response()->json([
                'success' => true,
                'message' => 'Submeters retrieved successfully',
                'data' => [
                    'submeters' => $submeters,
                    'property' => $property
                ]
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to retrieve submeters',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Store a newly created submeter.
     */
    public function store(Request $request, $propertyUuid): JsonResponse
    {
        try {
            $property = Property::where('uuid', $propertyUuid)->firstOrFail();

            $validator = Validator::make($request->all(), [
                'name' => 'required|string|max:255',
                'location' => 'nullable|string|max:255',
                'meter_number' => 'required|string|max:255|unique:submeters,meter_number',
                'parent_meter_id' => 'required|exists:meters,id',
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

            // Verify parent meter belongs to the same property
            $parentMeter = Meter::where('id', $request->parent_meter_id)
                ->where('property_id', $property->id)
                ->first();

            if (!$parentMeter) {
                return response()->json([
                    'success' => false,
                    'message' => 'Parent meter not found or does not belong to this property'
                ], 400);
            }

            $submeter = Submeter::create([
                'uuid' => Str::uuid(),
                'property_id' => $property->id,
                'parent_meter_id' => $request->parent_meter_id,
                'name' => $request->name,
                'location' => $request->location,
                'meter_number' => $request->meter_number,
                'description' => $request->description,
                'status' => $request->status ?? 'active',
                'metadata' => $request->metadata
            ]);

            $submeter->load(['parentMeter', 'connectedRooms.room']);

            return response()->json([
                'success' => true,
                'message' => 'Submeter created successfully',
                'data' => [
                    'submeter' => $submeter
                ]
            ], 201);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to create submeter',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Display the specified submeter.
     */
    /**
     * Display the specified submeter.
     */
    public function show($propertyUuid, $submeterUuid = null): JsonResponse
    {
        $id = $submeterUuid ?? $propertyUuid;

        try {
            $submeter = Submeter::where('uuid', $id)
                ->with(['property', 'parentMeter', 'connectedRooms.room', 'readings'])
                ->firstOrFail();

            return response()->json([
                'success' => true,
                'message' => 'Submeter retrieved successfully',
                'data' => [
                    'submeter' => $submeter
                ]
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Submeter not found',
                'error' => $e->getMessage()
            ], 404);
        }
    }

    /**
     * Update the specified submeter.
     */
    public function update(Request $request, $propertyUuid, $submeterUuid = null): JsonResponse
    {
        $id = $submeterUuid ?? $propertyUuid;

        try {
            $submeter = Submeter::where('uuid', $id)->firstOrFail();

            $validator = Validator::make($request->all(), [
                'name' => 'sometimes|required|string|max:255',
                'location' => 'nullable|string|max:255',
                'meter_number' => 'sometimes|required|string|max:255|unique:submeters,meter_number,' . $submeter->id,
                'parent_meter_id' => 'sometimes|required|exists:meters,id',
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

            // Verify parent meter belongs to the same property if changing
            if ($request->has('parent_meter_id')) {
                $parentMeter = Meter::where('id', $request->parent_meter_id)
                    ->where('property_id', $submeter->property_id)
                    ->first();

                if (!$parentMeter) {
                    return response()->json([
                        'success' => false,
                        'message' => 'Parent meter not found or does not belong to this property'
                    ], 400);
                }
            }

            $submeter->update($request->only([
                'name',
                'location',
                'meter_number',
                'parent_meter_id',
                'description',
                'status',
                'metadata'
            ]));

            $submeter->load(['parentMeter', 'connectedRooms.room']);

            return response()->json([
                'success' => true,
                'message' => 'Submeter updated successfully',
                'data' => [
                    'submeter' => $submeter
                ]
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to update submeter',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Remove the specified submeter.
     */
    public function destroy($propertyUuid, $submeterUuid = null): JsonResponse
    {
        $id = $submeterUuid ?? $propertyUuid;

        try {
            $submeter = Submeter::where('uuid', $id)->firstOrFail();

            // Check if submeter has active connected rooms
            if ($submeter->connectedRooms()->where('is_active', true)->exists()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Cannot delete submeter because it is connected to one or more rooms'
                ], 400);
            }

            $submeter->delete();

            return response()->json([
                'success' => true,
                'message' => 'Submeter deleted successfully'
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to delete submeter',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Connect rooms to the submeter.
     */
    public function connectRooms(Request $request, $propertyUuid, $submeterUuid = null): JsonResponse
    {
        $id = $submeterUuid ?? $propertyUuid;

        try {
            $submeter = Submeter::where('uuid', $id)->firstOrFail();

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
            // Note: We use $submeter->id (submeter's own ID), NOT $submeter->parent_meter_id
            foreach ($roomIds as $roomId) {
                $existingConnection = MeterRoomConnection::where('meterable_id', $submeter->id)
                    ->where('meterable_type', Submeter::class)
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
                        'meterable_id' => $submeter->id,
                        'meterable_type' => Submeter::class,
                        'room_id' => $roomId,
                        'connection_type' => 'submeter',
                        'is_active' => true,
                        'connected_at' => $now
                    ]);
                }
            }

            // Deactivate connections for rooms that are NOT in the new list
            $submeter->roomConnections()
                ->whereNotIn('room_id', $roomIds)
                ->update(['is_active' => false, 'disconnected_at' => $now]);

            $submeter->load(['connectedRooms.room']);

            return response()->json([
                'success' => true,
                'message' => 'Rooms connected successfully',
                'data' => [
                    'submeter' => $submeter,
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
     * Get connected rooms for the submeter.
     */
    public function getConnectedRooms($propertyUuid, $submeterUuid = null): JsonResponse
    {
        $id = $submeterUuid ?? $propertyUuid;

        try {
            $submeter = Submeter::where('uuid', $id)->firstOrFail();

            $connectedRooms = $submeter->connectedRooms()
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

    /**
     * Get submeters for a specific parent meter.
     */
    public function getByParentMeter($parentMeterUuid): JsonResponse
    {
        try {
            $parentMeter = Meter::where('uuid', $parentMeterUuid)->firstOrFail();

            $submeters = Submeter::forParentMeter($parentMeter->id)
                ->with(['connectedRooms.room'])
                ->active()
                ->get();

            return response()->json([
                'success' => true,
                'message' => 'Submeters retrieved successfully',
                'data' => [
                    'submeters' => $submeters,
                    'parent_meter' => $parentMeter
                ]
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to retrieve submeters',
                'error' => $e->getMessage()
            ], 500);
        }
    }
}
