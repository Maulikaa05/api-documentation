<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Carbon\Carbon;
use App\Models\WashingMachineUsage;

class WashingMachineUsageController extends Controller
{
    /**
     * Display a listing of the resource.
     *
     * @return \Illuminate\Http\Response
     */
    public function index()
    {
        return WashingMachineUsage::all();
    }

    /**
     * Get washing machine usage data by tenant.
     *
     * @return \Illuminate\Http\JsonResponse
     */
    public function getByTenant()
    {
        $user = Auth::user();

        if (!$user || !$user->tenant_id) {
            return response()->json(['error' => 'Unauthorized or invalid user'], 403);
        }

        $usages = WashingMachineUsage::with(['tenant', 'tenant.property', 'tenant.beds.room'])
            ->where('tenant_id', $user->tenant_id)
            ->get();

        $formattedUsages = $usages->map(function ($usage) {
            return [
                'usage_details' => $usage,
            ];
        });

        return response()->json([
            'data' => $formattedUsages,
        ]);
    }

    /**
     * Store washing machine usage data.
     *
     * @param \Illuminate\Http\Request $request
     * @return \Illuminate\Http\JsonResponse
     */
    public function store(Request $request)
    {
        $user = Auth::user();
        $tenant = $user->tenant;

        \Log::info('User ID: ' . $user->tenant_id);

        if (!$user || !$user->tenant_id) {
            return response()->json(['error' => 'Unauthorized or invalid user'], 403);
        }

        $token = 'WM-' . strtoupper(\Illuminate\Support\Str::random(6));

        $usage = WashingMachineUsage::create([
            'tenant_id' => $user->tenant_id,
            'property_id' => $tenant->property_id,
            'date' => Carbon::createFromFormat('d/m/Y', $request->input('date'))->format('Y-m-d'),
            'usage_token' => $token,
        ]);

        return response()->json([
            'message' => 'Washing machine usage stored successfully.',
            'data' => [
                'token' => $usage->usage_token,
            ],
        ]);
    }

    /**
     * Display a listing of the resource filtered by property.
     *
     * @param  int  $propertyId
     * @return \Illuminate\Http\Response
     */
    public function listByProperty(Request $request, $propertyId)
    {
        \Log::info("Fetching Washing Machine Usage for Property: $propertyId", $request->all());

        $query = WashingMachineUsage::where('property_id', $propertyId)
            ->with(['tenant', 'property', 'tenant.beds.room']);

        if ($request->has('start_date') && $request->has('end_date')) {
            $query->whereBetween('date', [$request->start_date, $request->end_date]);
        }

        $results = $query->latest('date')->get();
        \Log::info("Found " . $results->count() . " records.");

        if ($results->count() > 0) {
            \Log::info("First record relations: " . json_encode($results->first()->getRelations()));
        }

        return response()->json([
            'status' => 'success',
            'debug_message' => 'Served from listByProperty with relations',
            'data' => $results
        ]);
    }


    /**
     * Display the specified resource.
     *
     * @param  \App\Models\WashingMachineUsage  $washingMachineUsage
     * @return \Illuminate\Http\Response
     */
    public function show(WashingMachineUsage $washingMachineUsage)
    {
        return $washingMachineUsage;
    }

    /**
     * Update the specified resource in storage.
     *
     * @param  \Illuminate\Http\Request  $request
     * @param  \App\Models\WashingMachineUsage  $washingMachineUsage
     * @return \Illuminate\Http\Response
     */
    public function update(Request $request, WashingMachineUsage $washingMachineUsage)
    {
        $validated = $request->validate([
            'tenant_id' => 'sometimes|exists:tenants,id',
            'property_id' => 'sometimes|exists:properties,id',
            'date' => 'sometimes|date',
            'usage_token' => 'sometimes|string',
        ]);

        $washingMachineUsage->update($validated);

        return $washingMachineUsage;
    }

    /**
     * Remove the specified resource from storage.
     *
     * @param  \App\Models\WashingMachineUsage  $washingMachineUsage
     * @return \Illuminate\Http\Response
     */
    public function destroy(WashingMachineUsage $washingMachineUsage)
    {
        $washingMachineUsage->delete();

        return response()->noContent();
    }

    /**
     * Get washing machine usage data by tenant.
     *
     * @return \Illuminate\Http\JsonResponse
     */
    public function getByTenantId(Request $request)
    {
        $tenant_id = $request->route('tenant_id');

        $usages = WashingMachineUsage::with(['tenant', 'tenant.property', 'tenant.beds.room'])
            ->where('tenant_id', $tenant_id)
            ->get();

        $formattedUsages = $usages->map(function ($usage) {
            return [
                'usage_details' => $usage,
            ];
        });

        return response()->json([
            'data' => $formattedUsages,
        ]);
    }
}
