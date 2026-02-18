<?php

namespace App\Http\Controllers;

use App\Models\Bed;
use App\Models\TenantPayment;
use App\Models\DuePayment;
use App\Models\Complaint;
use App\Models\ElectricityBilling;
use App\Models\Tenant;
use App\Models\TenantBed;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class DashBoardController extends Controller
{
    public function get()
    {
        $user = auth()->user();

        return response()->json(
            [
                'property_count' => $user->properties()->where('status', 'active')->get()->count(),
                'bed_count' => $bedCount = $user->load([
                    'properties.rooms' => function ($query) {
                        $query->where('is_active', true);
                    },
                    'properties.rooms.beds'
                ])
                    ->properties->flatMap->rooms->flatMap->beds
                    ->count(),
                'tenant_count' => $user->properties()->withCount('tenants')->get()->sum('tenants_count'),
                'staff' => $user->staff()->where('status', 'active')->count(),
                'tenant_payment_for_properties' => $user->properties()
                    ->with([
                        'tenants.payments' => function ($query) {
                            $query->whereMonth('payment_date', Carbon::now()->month)
                                ->whereYear('payment_date', Carbon::now()->year)
                                ->whereNull('token')
                                ->where('status', 'paid');
                        }
                    ])->get()
                    ->flatMap(fn($property) => $property->tenants)
                    ->flatMap(fn($tenant) => $tenant->payments)
                    ->sum('amount_paid'),
                'unpaid_due_payments_for_properties' => $user->properties()
                    ->with([
                        'unpaidDuePayments' => function ($query) {
                            $query->whereMonth('due_date', Carbon::now()->month)
                                ->whereYear('due_date', Carbon::now()->year);
                        }
                    ])->get()
                    ->flatMap(fn($property) => $property->unpaidDuePayments)
                    ->sum('due_amount'),
                'inventory' => [
                    'vacant_beds' => Bed::whereIn(
                        'property_id',
                        $user->properties()->select('properties.id')->pluck('id')
                    )->where('occupancy_status', 'vacant')
                        ->whereHas('room', function ($query) {
                            $query->where('is_active', true);
                        })->count(),

                    'occupied_beds' => Bed::whereIn(
                        'property_id',
                        $user->properties()->select('properties.id')->pluck('id')
                    )->where('occupancy_status', 'occupied')
                        ->whereHas('room', function ($query) {
                            $query->where('is_active', true);
                        })->count(),
                ]
            ]
        );
    }

    /**
     * Get occupancy rate trends over time
     */
    public function getOccupancyTrends(Request $request)
    {
        $user = auth()->user();
        $days = $request->get('days', 30);
        $propertyId = $request->get('property_id');

        $propertyIds = $propertyId
            ? [$propertyId]
            : $user->properties()->pluck('properties.id')->toArray();

        $trends = [];
        $startDate = Carbon::now()->subDays($days);

        for ($i = 0; $i < $days; $i++) {
            $date = $startDate->copy()->addDays($i);

            $totalBeds = Bed::whereIn('property_id', $propertyIds)
                ->whereHas('room', function ($query) {
                    $query->where('is_active', true);
                })
                ->count();

            $occupiedBeds = TenantBed::whereIn('property_id', $propertyIds)
                ->where('move_in_date', '<=', $date)
                ->where(function ($query) use ($date) {
                    $query->whereNull('move_out_date')
                        ->orWhere('move_out_date', '>=', $date);
                })
                ->count();

            $occupancyRate = $totalBeds > 0 ? round(($occupiedBeds / $totalBeds) * 100, 2) : 0;

            $trends[] = [
                'date' => $date->format('Y-m-d'),
                'total_beds' => $totalBeds,
                'occupied_beds' => $occupiedBeds,
                'vacant_beds' => $totalBeds - $occupiedBeds,
                'occupancy_rate' => $occupancyRate
            ];
        }

        return response()->json([
            'success' => true,
            'data' => $trends
        ]);
    }

    /**
     * Get revenue analytics
     */
    public function getRevenueAnalytics(Request $request)
    {
        $user = auth()->user();
        $months = $request->get('months', 6);
        $propertyId = $request->get('property_id');

        $propertyIds = $propertyId
            ? [$propertyId]
            : $user->properties()->pluck('properties.id')->toArray();

        $revenueData = [];
        $startDate = Carbon::now()->subMonths($months)->startOfMonth();

        for ($i = 0; $i < $months; $i++) {
            $date = $startDate->copy()->addMonths($i);

            // Rent payments
            $rentRevenue = TenantPayment::whereHas('tenant', function ($query) use ($propertyIds) {
                $query->whereIn('property_id', $propertyIds);
            })
                ->whereMonth('payment_date', $date->month)
                ->whereYear('payment_date', $date->year)
                ->where('status', 'paid')
                ->sum('amount_paid');

            // Electricity billing
            $electricityRevenue = ElectricityBilling::whereIn('property_id', $propertyIds)
                ->whereMonth('billing_date', $date->month)
                ->whereYear('billing_date', $date->year)
                ->where('is_paid', true)
                ->sum('amount_per_tenant');

            $totalRevenue = $rentRevenue + $electricityRevenue;

            $revenueData[] = [
                'month' => $date->format('M Y'),
                'rent_revenue' => round($rentRevenue, 2),
                'electricity_revenue' => round($electricityRevenue, 2),
                'total_revenue' => round($totalRevenue, 2)
            ];
        }

        return response()->json([
            'success' => true,
            'data' => $revenueData
        ]);
    }

    /**
     * Get collection efficiency metrics
     */
    public function getCollectionEfficiency(Request $request)
    {
        $user = auth()->user();
        $month = $request->get('month', Carbon::now()->month);
        $year = $request->get('year', Carbon::now()->year);
        $propertyId = $request->get('property_id');

        $propertyIds = $propertyId
            ? [$propertyId]
            : $user->properties()->pluck('properties.id')->toArray();

        // Total due amount
        $totalDue = DuePayment::whereIn('property_id', $propertyIds)
            ->whereMonth('due_date', $month)
            ->whereYear('due_date', $year)
            ->sum('due_amount');

        // Total collected
        $totalCollected = TenantPayment::whereHas('tenant', function ($query) use ($propertyIds) {
            $query->whereIn('property_id', $propertyIds);
        })
            ->whereMonth('payment_date', $month)
            ->whereYear('payment_date', $year)
            ->where('status', 'paid')
            ->sum('amount_paid');

        // Outstanding amount - calculate from unpaid due payments
        // Since is_paid column doesn't exist, we calculate outstanding as total due minus collected
        $outstanding = $totalDue - $totalCollected;

        // Collection efficiency percentage
        $efficiency = $totalDue > 0 ? round(($totalCollected / $totalDue) * 100, 2) : 0;

        // Overdue payments - all due payments before today
        // Calculate as difference since is_paid doesn't exist
        $overdueTotal = DuePayment::whereIn('property_id', $propertyIds)
            ->where('due_date', '<', Carbon::now())
            ->sum('due_amount');

        $overduePaid = TenantPayment::whereHas('tenant', function ($query) use ($propertyIds) {
            $query->whereIn('property_id', $propertyIds);
        })
            ->where('payment_date', '<', Carbon::now())
            ->where('status', 'paid')
            ->sum('amount_paid');

        $overdue = max(0, $overdueTotal - $overduePaid);

        return response()->json([
            'success' => true,
            'data' => [
                'total_due' => round($totalDue, 2),
                'total_collected' => round($totalCollected, 2),
                'outstanding' => round($outstanding, 2),
                'overdue' => round($overdue, 2),
                'collection_efficiency' => $efficiency,
                'month' => Carbon::create($year, $month)->format('M Y')
            ]
        ]);
    }

    /**
     * Get complaint resolution metrics
     */
    public function getComplaintMetrics(Request $request)
    {
        $user = auth()->user();
        $days = $request->get('days', 30);
        $propertyId = $request->get('property_id');

        $propertyIds = $propertyId
            ? [$propertyId]
            : $user->properties()->pluck('properties.id')->toArray();

        $startDate = Carbon::now()->subDays($days);

        // Total complaints
        $totalComplaints = Complaint::whereIn('property_id', $propertyIds)
            ->where('created_at', '>=', $startDate)
            ->count();

        // Resolved complaints
        $resolvedComplaints = Complaint::whereIn('property_id', $propertyIds)
            ->where('created_at', '>=', $startDate)
            ->where('status', 'resolved')
            ->count();

        // Pending complaints
        $pendingComplaints = Complaint::whereIn('property_id', $propertyIds)
            ->whereIn('status', ['pending', 'in_progress'])
            ->count();

        // Average resolution time (in hours)
        $avgResolutionTime = Complaint::whereIn('property_id', $propertyIds)
            ->where('created_at', '>=', $startDate)
            ->where('status', 'resolved')
            ->whereNotNull('updated_at')
            ->selectRaw('AVG(TIMESTAMPDIFF(HOUR, created_at, updated_at)) as avg_hours')
            ->value('avg_hours');

        // Complaints by category - removed since category column doesn't exist
        // Return empty array for now
        $byCategory = [];

        return response()->json([
            'success' => true,
            'data' => [
                'total_complaints' => $totalComplaints,
                'resolved_complaints' => $resolvedComplaints,
                'pending_complaints' => $pendingComplaints,
                'resolution_rate' => $totalComplaints > 0 ? round(($resolvedComplaints / $totalComplaints) * 100, 2) : 0,
                'avg_resolution_time_hours' => round($avgResolutionTime ?? 0, 2),
                'by_category' => $byCategory
            ]
        ]);
    }

    /**
     * Get electricity consumption trends
     */
    public function getElectricityTrends(Request $request)
    {
        $user = auth()->user();
        $months = $request->get('months', 6);
        $propertyId = $request->get('property_id');

        $propertyIds = $propertyId
            ? [$propertyId]
            : $user->properties()->pluck('properties.id')->toArray();

        $trends = [];
        $startDate = Carbon::now()->subMonths($months)->startOfMonth();

        for ($i = 0; $i < $months; $i++) {
            $date = $startDate->copy()->addMonths($i);

            $monthlyData = ElectricityBilling::whereIn('property_id', $propertyIds)
                ->whereMonth('billing_date', $date->month)
                ->whereYear('billing_date', $date->year)
                ->selectRaw('
                    SUM(units_consumed) as total_units,
                    SUM(amount_per_tenant) as total_amount,
                    AVG(rate_per_unit) as avg_rate,
                    COUNT(DISTINCT tenant_id) as tenant_count
                ')
                ->first();

            $trends[] = [
                'month' => $date->format('M Y'),
                'total_units' => round($monthlyData->total_units ?? 0, 2),
                'total_amount' => round($monthlyData->total_amount ?? 0, 2),
                'avg_rate' => round($monthlyData->avg_rate ?? 0, 2),
                'tenant_count' => $monthlyData->tenant_count ?? 0,
                'avg_consumption_per_tenant' => $monthlyData->tenant_count > 0
                    ? round(($monthlyData->total_units ?? 0) / $monthlyData->tenant_count, 2)
                    : 0
            ];
        }

        return response()->json([
            'success' => true,
            'data' => $trends
        ]);
    }

    /**
     * Get tenant retention metrics
     */
    public function getTenantRetention(Request $request)
    {
        $user = auth()->user();
        $months = $request->get('months', 12);
        $propertyId = $request->get('property_id');

        $propertyIds = $propertyId
            ? [$propertyId]
            : $user->properties()->pluck('properties.id')->toArray();

        $retentionData = [];
        $startDate = Carbon::now()->subMonths($months)->startOfMonth();

        for ($i = 0; $i < $months; $i++) {
            $date = $startDate->copy()->addMonths($i);

            // New tenants (move-in)
            $newTenants = TenantBed::whereIn('property_id', $propertyIds)
                ->whereMonth('move_in_date', $date->month)
                ->whereYear('move_in_date', $date->year)
                ->distinct('tenant_id')
                ->count('tenant_id');

            // Tenants who left (move-out)
            $leftTenants = TenantBed::whereIn('property_id', $propertyIds)
                ->whereMonth('move_out_date', $date->month)
                ->whereYear('move_out_date', $date->year)
                ->whereNotNull('move_out_date')
                ->distinct('tenant_id')
                ->count('tenant_id');

            // Active tenants at end of month
            $endOfMonth = $date->copy()->endOfMonth();
            $activeTenants = TenantBed::whereIn('property_id', $propertyIds)
                ->where('move_in_date', '<=', $endOfMonth)
                ->where(function ($query) use ($endOfMonth) {
                    $query->whereNull('move_out_date')
                        ->orWhere('move_out_date', '>=', $endOfMonth);
                })
                ->distinct('tenant_id')
                ->count('tenant_id');

            $retentionData[] = [
                'month' => $date->format('M Y'),
                'new_tenants' => $newTenants,
                'left_tenants' => $leftTenants,
                'active_tenants' => $activeTenants,
                'net_change' => $newTenants - $leftTenants
            ];
        }

        return response()->json([
            'success' => true,
            'data' => $retentionData
        ]);
    }
}
