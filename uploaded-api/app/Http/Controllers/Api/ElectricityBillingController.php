<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\DailyMeterReading;
use App\Models\ElectricityBilling;
use App\Models\Property;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Validator;
use Carbon\Carbon;

class ElectricityBillingController extends Controller
{
    /**
     * Display a listing of electricity billings for a property.
     */
    public function index(Request $request, $propertyUuid): JsonResponse
    {
        try {
            $property = Property::where('uuid', $propertyUuid)->firstOrFail();

            $query = ElectricityBilling::forProperty($property->id)
                ->with(['tenant', 'room', 'meter', 'submeter', 'dailyReading']);

            // Filter by date range
            if ($request->has('start_date') && $request->has('end_date')) {
                $query->whereBetween('billing_date', [
                    $request->start_date,
                    $request->end_date
                ]);
            } elseif ($request->has('date')) {
                $query->forDate($request->date);
            }

            // Filter by payment status
            if ($request->has('is_paid')) {
                $query->where('is_paid', $request->boolean('is_paid'));
            }

            // Filter by room
            if ($request->has('room_id')) {
                $query->where('room_id', $request->room_id);
            }

            // Filter by tenant
            if ($request->has('tenant_id')) {
                $query->where('tenant_id', $request->tenant_id);
            }

            $billings = $query->orderBy('billing_date', 'desc')
                ->get();

            // Group billings by tenant ID
            $groupedBillings = $billings->groupBy('tenant_id')->map(function ($tenantBillings) {
                $firstBilling = $tenantBillings->first();
                return [
                    'tenant_id' => $firstBilling->tenant_id,
                    'tenant' => $firstBilling->tenant,
                    'total_amount' => $tenantBillings->sum('amount_per_tenant'),
                    'total_units' => $tenantBillings->sum('units_consumed'),
                    'is_paid' => $tenantBillings->every('is_paid'),
                    'billings' => $tenantBillings->map(function ($billing) {
                        // Ensure room relationship is loaded for each billing
                        $billing->load('room');
                        return $billing;
                    })->values()
                ];
            })->values();

            return response()->json([
                'success' => true,
                'message' => 'Electricity billings retrieved successfully',
                'data' => $groupedBillings
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to retrieve electricity billings',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Display the specified electricity billing.
     */
    public function show($billingUuid): JsonResponse
    {
        try {
            $billing = ElectricityBilling::where('uuid', $billingUuid)
                ->with(['tenant', 'room', 'meter', 'submeter', 'dailyReading', 'property'])
                ->firstOrFail();

            return response()->json([
                'success' => true,
                'message' => 'Electricity billing retrieved successfully',
                'data' => [
                    'billing' => $billing
                ]
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Electricity billing not found',
                'error' => $e->getMessage()
            ], 404);
        }
    }

    /**
     * Mark electricity billing as paid.
     */
    public function markPaid(Request $request, $billingUuid): JsonResponse
    {
        try {
            $billing = ElectricityBilling::where('uuid', $billingUuid)->firstOrFail();

            $validator = Validator::make($request->all(), [
                'payment_notes' => 'nullable|string|max:500'
            ]);

            if ($validator->fails()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Validation failed',
                    'errors' => $validator->errors()
                ], 422);
            }

            $billing->markAsPaid($request->payment_notes);

            return response()->json([
                'success' => true,
                'message' => 'Electricity billing marked as paid',
                'data' => [
                    'billing' => $billing->fresh()
                ]
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to mark billing as paid',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Mark electricity billing as unpaid.
     */
    public function markUnpaid($billingUuid): JsonResponse
    {
        try {
            $billing = ElectricityBilling::where('uuid', $billingUuid)->firstOrFail();
            $billing->markAsUnpaid();

            return response()->json([
                'success' => true,
                'message' => 'Electricity billing marked as unpaid',
                'data' => [
                    'billing' => $billing->fresh()
                ]
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to mark billing as unpaid',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Get billing summary for a property.
     */
    public function getSummary(Request $request, $propertyUuid): JsonResponse
    {
        try {
            $property = Property::where('uuid', $propertyUuid)->firstOrFail();

            $date = $request->get('date', Carbon::today()->toDateString());

            $summary = ElectricityBilling::forProperty($property->id)
                ->forDate($date)
                ->selectRaw('
                    COUNT(*) as total_billings,
                    COALESCE(SUM(amount_per_tenant), 0) as total_amount,
                    COALESCE(SUM(CASE WHEN is_paid = 1 THEN amount_per_tenant ELSE 0 END), 0) as paid_amount,
                    COALESCE(SUM(CASE WHEN is_paid = 0 THEN amount_per_tenant ELSE 0 END), 0) as unpaid_amount,
                    COUNT(CASE WHEN is_paid = 1 THEN 1 END) as paid_count,
                    COUNT(CASE WHEN is_paid = 0 THEN 1 END) as unpaid_count
                ')
                ->first();

            // Ensure summary object has default values if no records found
            if (!$summary || $summary->total_billings == 0) {
                $summary = (object) [
                    'total_billings' => 0,
                    'total_amount' => 0,
                    'paid_amount' => 0,
                    'unpaid_amount' => 0,
                    'paid_count' => 0,
                    'unpaid_count' => 0
                ];
            }

            return response()->json([
                'success' => true,
                'message' => 'Billing summary retrieved successfully',
                'data' => [
                    'summary' => $summary,
                    'date' => $date
                ]
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to retrieve billing summary',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Get tenant's electricity bills.
     */
    public function getTenantBills(Request $request, $tenantUuid): JsonResponse
    {
        try {
            $query = ElectricityBilling::whereHas('tenant', function ($q) use ($tenantUuid) {
                $q->where('uuid', $tenantUuid);
            })->with(['room', 'meter', 'submeter', 'dailyReading']);

            // Filter by date range
            if ($request->has('start_date') && $request->has('end_date')) {
                $query->whereBetween('billing_date', [
                    $request->start_date,
                    $request->end_date
                ]);
            }

            $billings = $query->orderBy('billing_date', 'desc')
                ->paginate($request->get('per_page', 15));

            return response()->json([
                'success' => true,
                'message' => 'Tenant electricity bills retrieved successfully',
                'data' => $billings
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to retrieve tenant electricity bills',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Get room's electricity bills.
     */
    public function getRoomBills(Request $request, $roomUuid): JsonResponse
    {
        try {
            $query = ElectricityBilling::whereHas('room', function ($q) use ($roomUuid) {
                $q->where('uuid', $roomUuid);
            })->with(['tenant', 'meter', 'submeter', 'dailyReading']);

            // Filter by date range
            if ($request->has('start_date') && $request->has('end_date')) {
                $query->whereBetween('billing_date', [
                    $request->start_date,
                    $request->end_date
                ]);
            }

            $billings = $query->orderBy('billing_date', 'desc')
                ->paginate($request->get('per_page', 15));

            return response()->json([
                'success' => true,
                'message' => 'Room electricity bills retrieved successfully',
                'data' => $billings
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to retrieve room electricity bills',
                'error' => $e->getMessage()
            ], 500);
        }
    }
    /**
     * Get monthly billing statistics (total and daily breakup).
     */
    public function getMonthlyStats(Request $request, $propertyUuid): JsonResponse
    {
        try {
            $property = Property::where('uuid', $propertyUuid)->firstOrFail();

            $year = $request->get('year', Carbon::now()->year);
            $month = $request->get('month', Carbon::now()->month);

            // 1. Get Totals from DailyMeterReading (Source of Truth for Consumption)
            $readingsQuery = DailyMeterReading::forProperty($property->id)
                ->whereYear('reading_date', $year)
                ->whereMonth('reading_date', $month)
                ->whereNull('submeter_id'); // Only Main Meter readings

            // Clone query BEFORE executing first() to avoid mutation
            $monthSummary = (clone $readingsQuery)->selectRaw('
                COALESCE(SUM(units_consumed), 0) as total_units,
                COALESCE(SUM(total_amount), 0) as total_amount
            ')->first();

            // 2. Daily Breakup (Grouped by Date) from DailyMeterReading
            $dailyBreakup = (clone $readingsQuery)
                ->selectRaw('
                    reading_date as billing_date,
                    COALESCE(SUM(units_consumed), 0) as total_units,
                    COALESCE(SUM(total_amount), 0) as total_amount
                ')
                ->groupBy('reading_date')
                ->orderBy('reading_date', 'desc')
                ->get();

            return response()->json([
                'success' => true,
                'message' => 'Monthly statistics retrieved successfully',
                'data' => [
                    'month_summary' => $monthSummary,
                    'daily_breakup' => $dailyBreakup,
                    'year' => $year,
                    'month' => $month
                ]
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to retrieve monthly statistics',
                'error' => $e->getMessage()
            ], 500);
        }
    }
}
