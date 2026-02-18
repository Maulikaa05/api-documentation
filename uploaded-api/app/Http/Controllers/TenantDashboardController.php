<?php

namespace App\Http\Controllers;

use Illuminate\Support\Facades\Auth;
use App\Models\Tenant;
use App\Models\DuePayment;
use App\Models\TenantsElectricity;
use App\Models\WashingMachineUsage;
use App\Models\TenantPayment;

class TenantDashboardController extends Controller
{
    /**
     * Get tenant dashboard details.
     *
     * @return \Illuminate\Http\JsonResponse
     */
    public function get()
    {
        $tenant = Auth::user();

        if (!$tenant || !$tenant->tenant_id) {
            return response()->json(['error' => 'Unauthorized or invalid tenant'], 403);
        }

        $tenantDetails = Tenant::with(['property', 'beds.bed.room'])
            ->where('id', $tenant->tenant_id)
            ->first();

        if (!$tenantDetails) {
            return response()->json(['error' => 'Tenant details not found'], 404);
        }

        $duePayment = DuePayment::where('tenant_id', $tenant->tenant_id)
            ->whereMonth('due_date', now()->month)
            ->whereYear('due_date', now()->year)
            ->first();

        $pendingPayment = TenantPayment::where('tenant_id', $tenant->tenant_id)
            ->where('status', 'pending')
            ->whereNotNull('token')
            ->latest()
            ->first();

        return response()->json([
            'tenant_id' => $tenantDetails->id,
            'property_name' => $tenantDetails->property->name ?? null,
            'address' => $tenantDetails->property->address ?? null,
            'room_number' => $tenantDetails->beds->bed->room->name ?? null,
            'bed_number' => $tenantDetails->beds->bed->name ?? null,
            'tenant_name' => $tenantDetails->name,
            'due_payment_amount' => $duePayment ? $duePayment->due_amount : 0,
            'due_payment_id' => $duePayment ? $duePayment->id : null,
            'due_payment_status' => $duePayment ? $duePayment->status : null,
            'pending_payment_token' => $pendingPayment ? $pendingPayment->token : null,
            'total_electricity_bill' => TenantsElectricity::where('tenant_id', $tenant->tenant_id)
                ->whereMonth('billing_date', now()->month)
                ->whereYear('billing_date', now()->year)
                ->sum('bill'),
            'washing_machine_usage_count' => WashingMachineUsage::where('tenant_id', $tenant->tenant_id)
                ->whereMonth('date', now()->month)
                ->whereYear('date', now()->year)
                ->count(),
            'washing_machine_total_amount' => WashingMachineUsage::where('tenant_id', $tenant->tenant_id)
                ->whereMonth('date', now()->month)
                ->whereYear('date', now()->year)
                ->count() * 50, // Assuming 50 per usage
        ]);
    }

    /**
     * Get authenticated tenant's move-out info (tenant_id, bed_id, property_id)
     *
     * @return \Illuminate\Http\JsonResponse
     */
    public function getMoveOutInfo()
    {
        $user = Auth::user();
        $tenant = $user->tenant;

        if (!$tenant) {
            return response()->json(['error' => 'No tenant found for user'], 404);
        }

        $tenantBed = $tenant->beds()->latest()->first(); // get the latest/current bed assignment

        if (!$tenantBed) {
            return response()->json(['error' => 'No bed assigned to tenant'], 404);
        }

        return response()->json([
            'tenant_id' => $tenant->id,
            'bed_id' => $tenantBed->bed_id,
            'property_id' => $tenantBed->property_id,
        ]);
    }
}
