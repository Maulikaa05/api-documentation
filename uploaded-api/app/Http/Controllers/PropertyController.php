<?php

namespace App\Http\Controllers;

use App\Http\Resources\PropertyResource;
use App\Models\Access;
use App\Models\Property;
use App\Models\PropertyDetail;
use Illuminate\Http\Request;

class PropertyController extends Controller
{
    // List all properties
    public function list()
    {
        $user = auth()->user();

        $properties = $user->properties()->where('status','active')->with('propertyDetails')->get();

        return PropertyResource::collection($properties);
    }

    public function listPropertyInventory()
{
    $user = auth()->user();

    // Fetch properties with nested relationships
    $properties = $user->properties()
    ->whereHas('floors') // Only get properties that have at least one floor
    ->with([
        'propertyDetails',
        'floors.rooms.beds'
    ])
    ->withCount([
        'beds as vacant_beds' => function ($query) {
            $query->where('occupancy_status', 'vacant')
                  ->whereHas('room', function($roomQuery) {
                      $roomQuery->where('is_active', true);
                  });
        },
        'beds as occupied_beds' => function ($query) {
            $query->where('occupancy_status', 'occupied')
                  ->whereHas('room', function($roomQuery) {
                      $roomQuery->where('is_active', true);
                  });
        }
    ])
    ->get();

    return response()->json([
        'status' => 'success',
        'data' => $properties
    ], 200);
    }




    // Store a new property
    public function store(Request $request)
    {
        $request->validate([
            'name' => 'required|string|max:255',
            'branch' => 'required|string|max:255',
            'address' => 'required|array',
            'address.pincode' => 'required|string|max:10',
            'address.city' => 'required|string|max:255',
            'address.state' => 'required|string|max:255',
            'address.house_flat_block_no' => 'required|string|max:255',
            'address.locality' => 'required|string|max:255',
        ]);

        $property = Property::createProperty($request->name, $request->branch, $request->address);
        $property->save();

        $user = auth()->user(); // Get the logged-in user
        Access::create([
            'user_id' => $user->id,
            'property_id' => $property->id,
        ]);

        return response()->json($property, 201);
    }

    public function updateProperty(Request $request)
    {
        $request->validate([
            'name' => 'sometimes|string|max:255',
            'branch' => 'sometimes|string|max:255',
            'address' => 'sometimes|array',
            'address.pincode' => 'sometimes|string|max:10',
            'address.city' => 'sometimes|string|max:255',
            'address.state' => 'sometimes|string|max:255',
            'address.house_flat_block_no' => 'sometimes|string|max:255',
            'address.locality' => 'sometimes|string|max:255',
        ]);

        $property = Property::where('uuid', $request->route('uuid'))->firstOrFail();
        $property->update($request->only(['name', 'branch', 'address']));

        return response()->json($property, 200);
    }



    // Store a new propertyDetail
    public function createPropertyDetails(Request $request)
    {
        $propertyUuid = $request->route('uuid');
        $property = Property::where('uuid', $propertyUuid)->firstOrFail();

        $request->validate([
            'occupant_gender' => 'required',
            'best_suited' => 'required',
        ]);

        // Check if property details already exist
        $propertyDetail = PropertyDetail::where('property_id', $property->id)->first();

        if ($propertyDetail) {
            // Update if exists
            $propertyDetail->update([
                'occupant_gender' => $request->occupant_gender,
                'best_suited' => $request->best_suited,
            ]);
        } else {
            // Create if not exists
            $propertyDetail = PropertyDetail::create([
                'property_id' => $property->id,
                'occupant_gender' => $request->occupant_gender,
                'best_suited' => $request->best_suited,
            ]);
        }

        return response()->json($propertyDetail, $propertyDetail->wasRecentlyCreated ? 201 : 200);
    }

    // Show a specific property
    public function show(string $uuid)
    {
        $property = Property::where('uuid', $uuid)
            ->with([
                'propertyDetails',
                'rental',
                'charges',
                'roomTypes.features',
                'floors.rooms.beds',
                'tenants',
                'option'
            ])
            ->firstOrFail();

        // Check if the user has access
        if (!Access::where('user_id', auth()->id())->where('property_id', $property->id)->exists()) {
            abort(403, 'Unauthorized access');
        }

        return response()->json([
            'status' => true,
            'message' => 'Property details fetched successfully',
            'data' => $property
        ], 200);
    }


    // Update a property
    public function update(Request $request, string $uuid)
    {
        $property = Property::where('uuid', $uuid)->firstOrFail();

        $request->validate([
            'name' => 'sometimes|string|max:255',
            'branch' => 'sometimes|string|max:255',
        ]);

        $property->update($request->only(['name', 'branch']));
        return response()->json($property, 200);
    }

    /**
     * Safe update for property details - only updates non-relationship fields
     * Does not affect foreign keys or relationships
     */
    public function safeUpdate(Request $request, string $uuid)
    {
        try {
            $property = Property::where('uuid', $uuid)->firstOrFail();

            // Check if user has access to this property
            if (!Access::where('user_id', auth()->id())->where('property_id', $property->id)->exists()) {
                return response()->json([
                    'status' => 'error',
                    'message' => 'Unauthorized access'
                ], 403);
            }

            $request->validate([
                'name' => 'sometimes|string|max:255',
                'branch' => 'sometimes|string|max:255',
                'address' => 'sometimes|array',
                'address.pincode' => 'sometimes|string|max:10',
                'address.city' => 'sometimes|string|max:255',
                'address.state' => 'sometimes|string|max:255',
                'address.house_flat_block_no' => 'sometimes|string|max:255',
                'address.locality' => 'sometimes|string|max:255',
                'status' => 'sometimes|string|in:active,inactive',
            ]);

            // Only allow updating safe fields (not id, uuid, or timestamps)
            $safeFields = ['name', 'branch', 'address', 'status'];
            $updateData = $request->only($safeFields);

            $property->update($updateData);
            $property->refresh();

            return response()->json([
                'status' => 'success',
                'message' => 'Property updated successfully',
                'data' => $property
            ], 200);
        } catch (\Illuminate\Validation\ValidationException $e) {
            return response()->json([
                'status' => 'error',
                'message' => 'Validation failed',
                'errors' => $e->errors()
            ], 422);
        } catch (\Exception $e) {
            return response()->json([
                'status' => 'error',
                'message' => 'Failed to update property',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    // Delete a property
    public function destroy(string $uuid)
    {
        $property = Property::where('uuid', $uuid)->firstOrFail();
        $property->delete();

        return response()->json(['message' => 'Property deleted successfully'], 200);
    }
}
