<?php

namespace App\Http\Controllers;

use App\Models\Bed;
use App\Models\Property;
use App\Models\TenantBed;
use App\Models\TenantRental;
use App\Models\MovedOutHistory;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class BedController extends Controller
{
    public function getBedsStatusForProperty(Request $request)
{
    $date = $request->query('date', now()->toDateString()); // Default: today
    $propertyId = $request->route('uuid');

    $property = Property::where('uuid', $propertyId)->firstOrFail();

    // Fetch all beds for the given property, excluding beds from inactive rooms
    $beds = Bed::where('property_id', $property->id)
        ->whereHas('room', function($query) {
            $query->where('is_active', true);
        })
        ->get();

    // Get tenants assigned to beds on the given date
    $tenantBeds = TenantBed::where(function ($query) use ($date) {
            $query->where(function ($q) use ($date) {
                      $q->whereNull('move_out_date')
                        ->orWhere('move_out_date', '>=', $date);
                  });
        })
        ->get()
        ->groupBy('bed_id'); // Group tenant data by bed_id

    // Process bed statuses
    $response = $beds->map(function ($bed) use ($tenantBeds, $date) {
        $tenantData = $tenantBeds[$bed->id] ?? null;
        $status = 'VACANT'; // Default

        if ($tenantData) {
            foreach ($tenantData as $tenant) {
                $moveInDate = Carbon::parse($tenant->move_in_date);
                if ($moveInDate->greaterThanOrEqualTo($date)) {
                    $status = 'MOVE_IN';
                } elseif ($tenant->move_out_date && $tenant->move_out_date < $date) {
                    $status = 'MOVEOUT';
                } else {
                    $status = 'OCCUPIED';
                }
            }
        }

        return [
            'id' => $bed->id,
            'bed_number' => $bed->name,
            'occupancy_status' => $status
        ];
    });

    return response()->json([
        'date' => $date,
        'property_id' => $propertyId,
        'beds' => $response
    ]);
}

    public function removeTenantFromBed(Request $request, $bedId)
    {
        try {
            $request->validate([
                'reason' => 'nullable|string|max:500',
            ]);

            // Find the tenant bed record
            $tenantBed = TenantBed::where('bed_id', $bedId)
                ->whereNull('move_out_date')
                ->first();

            if (!$tenantBed) {
                return response()->json([
                    'status' => 'error',
                    'message' => 'No active tenant found for this bed'
                ], 404);
            }

            DB::transaction(function () use ($tenantBed, $request) {
                // Create entry in moved_out_history table
                MovedOutHistory::create([
                    'tenant_id' => $tenantBed->tenant_id,
                    'bed_id' => $tenantBed->bed_id,
                    'property_id' => $tenantBed->property_id,
                    'room_id' => $tenantBed->room_id,
                    'move_in_date' => $tenantBed->move_in_date,
                    'move_out_date' => now()->toDateString(),
                    'reason' => $request->input('reason', 'Removed by admin')
                ]);

                // Update tenant_beds record with move_out_date
                $tenantBed->update([
                    'move_out_date' => now()->toDateString()
                ]);

                // Update bed status to vacant
                $bed = Bed::find($tenantBed->bed_id);
                if ($bed) {
                    $bed->update(['occupancy_status' => 'VACANT']);
                }
            });

            return response()->json([
                'status' => 'success',
                'message' => 'Tenant removed from bed successfully'
            ], 200);

        } catch (\Exception $e) {
            return response()->json([
                'status' => 'error',
                'message' => 'Failed to remove tenant from bed: ' . $e->getMessage()
            ], 500);
        }
    }
}
