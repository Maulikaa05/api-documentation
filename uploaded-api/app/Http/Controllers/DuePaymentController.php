<?php

namespace App\Http\Controllers;

use App\Models\DuePayment;
use App\Models\Property;
use App\Models\Tenant;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use App\Models\TenantRental;
use App\Models\TenantBed;
use App\Models\WashingMachineUsage;
use App\Models\TenantsElectricity;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

class DuePaymentController extends Controller
{
    // GET /due-payments
    public function index()
    {
        return response()->json(DuePayment::all(), 200);
    }


    public function getByTenant($tenant_id)
    {
        $duePayments = DuePayment::where('tenant_id', $tenant_id)->get();

        if ($duePayments->isEmpty()) {
            return response()->json(['message' => 'No due payments found for this tenant.'], 404);
        }

        return response()->json($duePayments, 200);
    }

    public function getByProperty(Request $request, $property_id)
    {
        $property_uuid = $request->route('uuid');
        $property_id = Property::where('uuid', $property_uuid)->value('id');
        // Get all tenant IDs for this property
        $tenantIds = Tenant::where('property_id', $property_id)->pluck('id');

        // Get all due payments where tenant_id is in the list
        $duePayments = DuePayment::with(['tenant.beds.room', 'tenant.property']) // Eager load nested relationships
            ->whereIn('tenant_id', $tenantIds)
            ->whereYear('due_date', now()->year)
            ->whereMonth('due_date', now()->month)
            ->get();

        if ($duePayments->isEmpty()) {
            return response()->json(['message' => 'No due payments found for this property.'], 404);
        }

        // Add electricity data for each tenant
        $previousMonth = now()->subMonth();
        $previousMonthStart = $previousMonth->copy()->startOfMonth();
        $previousMonthEnd = $previousMonth->copy()->endOfMonth();

        $duePayments->each(function ($duePayment) use ($previousMonthStart, $previousMonthEnd) {
            $tenantId = $duePayment->tenant_id;

            // Get total electricity amount for this tenant for last month
            $electricityData = TenantsElectricity::where('tenant_id', $tenantId)
                ->selectRaw('SUM(bill) as total_amount, SUM(unit_consumed) as total_units')
                ->where(function ($query) use ($previousMonthStart, $previousMonthEnd) {
                    $query->whereBetween('billing_date', [$previousMonthStart, $previousMonthEnd])
                        ->orWhere(function ($subQuery) use ($previousMonthStart, $previousMonthEnd) {
                            $subQuery->whereNull('billing_date')
                                ->whereBetween('created_at', [$previousMonthStart, $previousMonthEnd]);
                        });
                })
                ->first();

            $duePayment->electricity_amount = $electricityData ? $electricityData->total_amount : 0;
            $duePayment->electricity_units = $electricityData ? round($electricityData->total_units, 2) : 0;
        });

        return response()->json($duePayments, 200);
    }

    /**
     * Download CSV file for due payments by property
     */
    public function downloadCsv(Request $request, $property_uuid)
    {
        $property = Property::where('uuid', $property_uuid)->first();

        if (!$property) {
            return response()->json(['message' => 'Property not found'], 404);
        }

        $property_id = $property->id;
        $tenantIds = Tenant::where('property_id', $property_id)->pluck('id');

        // Get all due payments with tenant and property data for current month only
        $duePayments = DuePayment::with([
            'tenant' => function ($query) {
                $query->select('id', 'name', 'mobile', 'email', 'property_id')
                    ->with([
                        'property' => function ($query) {
                            $query->select('id', 'name');
                        },
                        'beds' => function ($query) {
                            $query->with('room');
                        }
                    ]);
            }
        ])
            ->whereIn('tenant_id', $tenantIds)
            ->whereYear('due_date', now()->year)
            ->whereMonth('due_date', now()->month)
            ->get();

        if ($duePayments->isEmpty()) {
            return response()->json(['message' => 'No due payments found for this property for the current month.'], 404);
        }

        // Prepare date range for last month electricity
        $previousMonth = now()->subMonth();
        $previousMonthStart = $previousMonth->copy()->startOfMonth();
        $previousMonthEnd = $previousMonth->copy()->endOfMonth();

        // 1. Process Active Due Payments (Existing Logic)
        $duePayments->each(function ($duePayment) use ($previousMonthStart, $previousMonthEnd) {
            $tenantId = $duePayment->tenant_id;

            // Get total electricity amount for this tenant for last month
            $electricityData = TenantsElectricity::where('tenant_id', $tenantId)
                ->selectRaw('SUM(bill) as total_amount, SUM(unit_consumed) as total_units')
                ->where(function ($query) use ($previousMonthStart, $previousMonthEnd) {
                    $query->whereBetween('billing_date', [$previousMonthStart, $previousMonthEnd])
                        ->orWhere(function ($subQuery) use ($previousMonthStart, $previousMonthEnd) {
                            $subQuery->whereNull('billing_date')
                                ->whereBetween('created_at', [$previousMonthStart, $previousMonthEnd]);
                        });
                })
                ->first();

            $duePayment->electricity_amount = $electricityData ? $electricityData->total_amount : 0;
            $duePayment->electricity_units = $electricityData ? round($electricityData->total_units, 2) : 0;

            // Calculate total amount (Due Amount + Electricity Amount)
            $duePayment->total_amount_calculated = $duePayment->due_amount;
        });

        // 2. Fetch Inactive/Missing Tenants based on Electricity Usage
        // Find all tenant IDs that have electricity records for this period/property but are NOT in the due payments list
        $existingTenantIds = $duePayments->pluck('tenant_id')->toArray();

        $missingTenantIds = TenantsElectricity::whereHas('tenant', function ($q) use ($property_id) {
            $q->where('property_id', $property_id);
        })
            ->where(function ($query) use ($previousMonthStart, $previousMonthEnd) {
                $query->whereBetween('billing_date', [$previousMonthStart, $previousMonthEnd])
                    ->orWhere(function ($subQuery) use ($previousMonthStart, $previousMonthEnd) {
                        $subQuery->whereNull('billing_date')
                            ->whereBetween('created_at', [$previousMonthStart, $previousMonthEnd]);
                    });
            })
            ->whereNotIn('tenant_id', $existingTenantIds)
            ->distinct()
            ->pluck('tenant_id');

        // 3. Process Missing Tenants and Merge
        if ($missingTenantIds->isNotEmpty()) {
            $missingTenants = Tenant::whereIn('id', $missingTenantIds)
                ->with([
                    'property' => function ($q) {
                        $q->select('id', 'name');
                    },
                    'beds' => function ($q) {
                        $q->with('room');
                    }
                ])
                ->get();

            foreach ($missingTenants as $tenant) {
                // Get Electricity for this missing tenant
                $electricityData = TenantsElectricity::where('tenant_id', $tenant->id)
                    ->selectRaw('SUM(bill) as total_amount, SUM(unit_consumed) as total_units')
                    ->where(function ($query) use ($previousMonthStart, $previousMonthEnd) {
                        $query->whereBetween('billing_date', [$previousMonthStart, $previousMonthEnd])
                            ->orWhere(function ($subQuery) use ($previousMonthStart, $previousMonthEnd) {
                                $subQuery->whereNull('billing_date')
                                    ->whereBetween('created_at', [$previousMonthStart, $previousMonthEnd]);
                            });
                    })
                    ->first();

                $electricityAmount = $electricityData ? $electricityData->total_amount : 0;
                $electricityUnits = $electricityData ? $electricityData->total_units : 0;

                // Only include inactive/missing tenants if they have electricity usage
                if ($electricityUnits > 0) {
                    // Calculate days stayed (best effort or fetch actual move out)
                    // We'll calculate it based on bed history if available, or default to month days if unclear
                    $bed = TenantBed::where('tenant_id', $tenant->id)->latest()->first();
                    $daysStayed = $previousMonthEnd->day;
                    if ($bed && $bed->move_out_date) {
                        $moveOutDate = Carbon::parse($bed->move_out_date);
                        if ($moveOutDate->lt($previousMonthStart)) {
                            $daysStayed = 0;
                        } elseif ($moveOutDate->between($previousMonthStart, $previousMonthEnd)) {
                            $daysStayed = $moveOutDate->day;
                        }
                    }

                    // Create a pseudo-DuePayment object
                    $inactiveEntry = new DuePayment();
                    $inactiveEntry->tenant = $tenant;
                    $inactiveEntry->tenant_id = $tenant->id;
                    $inactiveEntry->due_amount = 0;
                    $inactiveEntry->electricity_amount = $electricityAmount;
                    $inactiveEntry->electricity_units = $electricityUnits;
                    $inactiveEntry->total_amount_calculated = $electricityAmount; // Only electricity
                    $inactiveEntry->status = 'Inactive/Moved Out';
                    $inactiveEntry->due_date = null;
                    $inactiveEntry->rent_due = 0;
                    $inactiveEntry->washing_machine_usages = 0;
                    $inactiveEntry->washing_due = 0;
                    $inactiveEntry->days_stayed = $daysStayed;
                    $inactiveEntry->days_in_month = $previousMonthEnd->day;
                    $inactiveEntry->move_in_date = $bed ? $bed->move_in_date : null;
                    $inactiveEntry->move_out_date = $bed ? $bed->move_out_date : null;
                    $inactiveEntry->original_rent = 0;

                    // Add to collection
                    $duePayments->push($inactiveEntry);
                }
            }
        }

        // Sort by Room Name
        $duePayments = $duePayments->sortBy(function ($duePayment) {
            return $duePayment->tenant->beds->room->name ?? 'Z';
        });

        // Calculate totals for summary
        $totalDueAmount = $duePayments->sum('due_amount');
        $totalElectricityAmount = $duePayments->sum('electricity_amount');
        $grandTotalAmount = $duePayments->sum('total_amount_calculated');

        // Create CSV content
        $csvContent = "Room,Tenant Name,Property Name,Mobile,Email,Due Amount,Electricity Amount,Electricity Units,Total Amount,Status,Due Date,Rent Due,Washing Machine Usages,Washing Due,Days Stayed,Days In Month,Move-in Date,Move-out Date,Original Rent\n";

        foreach ($duePayments as $duePayment) {
            // Determine move-out date
            $latestBed = \App\Models\TenantBed::where('tenant_id', $duePayment->tenant_id)->latest()->first();
            $moveOutDate = $duePayment->move_out_date ?? ($latestBed->move_out_date ?? '');

            $row = [
                $duePayment->tenant->beds->room->name ?? 'N/A',
                $duePayment->tenant->name ?? '',
                $duePayment->tenant->property->name ?? '',
                $duePayment->tenant->mobile ?? '',
                $duePayment->tenant->email ?? '',
                number_format($duePayment->due_amount, 2),
                number_format($duePayment->electricity_amount ?? 0, 2),
                number_format($duePayment->electricity_units ?? 0, 2),
                number_format($duePayment->total_amount_calculated, 2),
                $duePayment->status ?? '',
                $duePayment->due_date ? date('Y-m-d', strtotime($duePayment->due_date)) : '',
                number_format($duePayment->rent_due ?? 0, 2),
                $duePayment->washing_machine_usages ?? 0,
                number_format($duePayment->washing_due ?? 0, 2),
                $duePayment->days_stayed ?? 0,
                $duePayment->days_in_month ?? 0,
                $duePayment->move_in_date ? date('Y-m-d', strtotime($duePayment->move_in_date)) : '',
                $moveOutDate ? date('Y-m-d', strtotime($moveOutDate)) : '',
                number_format($duePayment->original_rent ?? 0, 2)
            ];

            $csvContent .= '"' . implode('","', $row) . "\"\n";
        }

        // Add Roomwise Electricity Summary Table
        $csvContent .= "\n\nElectricity Consumption Summary (Roomwise)\n";
        $csvContent .= "Room,Consumed Units\n";

        // Fetch Electricity records for the previous month directly to get accurate room totals
        $previousMonth = now()->subMonth();
        $roomStats = \App\Models\Electricity::with('room')
            ->where('property_id', $property_id)
            ->where(function ($query) use ($previousMonth) {
                $query->whereMonth('created_at', $previousMonth->month)
                    ->whereYear('created_at', $previousMonth->year);
            })
            ->get()
            ->groupBy(function ($item) {
                return $item->room->name ?? 'Unknown Room';
            })
            ->map(function ($group) {
                return $group->sum('unit_consumed');
            });

        foreach ($roomStats as $roomName => $units) {
            $csvContent .= '"' . $roomName . '","' . number_format($units, 2) . "\"\n";
        }

        // Create filename
        $currentDate = date('Y-m-d');
        $currentMonth = date('Y-m');
        $filename = "tenant_rents_{$property->name}_{$currentMonth}.csv";

        // Return CSV as downloadable response
        return response($csvContent)
            ->header('Content-Type', 'text/csv')
            ->header('Content-Disposition', "attachment; filename=\"{$filename}\"")
            ->header('Cache-Control', 'no-cache, must-revalidate')
            ->header('Expires', 'Sat, 26 Jul 1997 05:00:00 GMT');
    }

    // GET /my-due-payments
    public function show()
    {
        $user = Auth::user();

        if (!$user || !$user->tenant_id) {
            return response()->json(['message' => 'Unauthorized or Not a Tenant'], 403);
        }

        $duePayments = DuePayment::query()
            ->where('tenant_id', $user->tenant_id)
            ->orderBy('due_date', 'desc')
            ->get();

        // If no due payment found, return empty array
        if ($duePayments->isEmpty()) {
            return response()->json([], 200);
        }

        return response()->json($duePayments, 200);
    }

    // POST /due-payments
    public function store(Request $request)
    {
        $validated = $request->validate([
            'tenant_id' => 'required|exists:tenants,id',
            'due_date' => 'required|date',
            'due_amount' => 'required|numeric|min:0',
        ]);

        $duePayment = DuePayment::create($validated);

        return response()->json($duePayment, 201);
    }

    // PUT /due-payments/{id}
    public function update(Request $request, $id)
    {
        $duePayment = DuePayment::find($id);
        if (!$duePayment) {
            return response()->json(['message' => 'Not Found'], 404);
        }

        $validated = $request->validate([
            'tenant_id' => 'sometimes|exists:tenants,id',
            'due_date' => 'sometimes|date',
            'due_amount' => 'sometimes|numeric|min:0',
        ]);

        $duePayment->update($validated);

        return response()->json($duePayment, 200);
    }

    // DELETE /due-payments/{id}
    public function destroy($id)
    {
        $duePayment = DuePayment::find($id);
        if (!$duePayment) {
            return response()->json(['message' => 'Not Found'], 404);
        }

        $duePayment->delete();

        return response()->json(['message' => 'Deleted'], 200);
    }

    // POST /due-payments/generate
    public function generateDue(Request $request)
    {
        $today = Carbon::now();
        $monthStart = $today->copy()->subMonth()->startOfMonth(); // previous month start
        $monthEnd = $today->copy()->subMonth()->endOfMonth();     // previous month end
        $dueDate = $today->copy()->day(7)->toDateString(); // 7th of current month
        $washingMachineCharge = 50;
        $created = [];

        // Get all tenant IDs from tenant_beds where moveout date is not null
        $tenantIds = TenantBed::whereNull('move_out_date')->pluck('tenant_id')->unique();
        $tenants = \App\Models\Tenant::whereIn('id', $tenantIds)->get();

        foreach ($tenants as $tenant) {
            $rental = $tenant->rentals()->latest()->first();
            if (!$rental)
                continue;

            // Check if due already exists for this tenant and previous month
            $alreadyExists = \App\Models\DuePayment::where('tenant_id', $tenant->id)
                ->whereMonth('due_date', $today->month)
                ->whereYear('due_date', $today->year)
                ->exists();
            if ($alreadyExists)
                continue;

            // Calculate rent for previous month
            $rent = $rental->rent;
            $moveInDate = Carbon::parse($rental->move_in_date);
            $daysInMonth = $monthEnd->day;
            $daysStayed = $daysInMonth;
            $rentDue = $rent;

            // If move-in is in the previous month, calculate per-day rent for days stayed in that month
            if ($moveInDate->month == $monthStart->month && $moveInDate->year == $monthStart->year) {
                $daysStayed = $daysInMonth - $moveInDate->day + 1;
                $rentDue = round(($rent / $daysInMonth) * $daysStayed, 2);
            }

            // Washing machine usages for this tenant in the previous month
            $usageCount = WashingMachineUsage::where('tenant_id', $tenant->id)
                ->whereBetween('date', [$monthStart->toDateString(), $monthEnd->toDateString()])
                ->count();

            $electricityData = TenantsElectricity::where('tenant_id', $tenant->id)
                ->selectRaw('SUM(bill) as total_amount, SUM(unit_consumed) as total_units')
                ->where(function ($query) use ($monthStart, $monthEnd) {
                    $query->whereBetween('billing_date', [$monthStart->toDateString(), $monthEnd->toDateString()]);
                })
                ->orWhere(function ($subQuery) use ($monthStart, $monthEnd) {
                    $subQuery->whereNull('billing_date')
                        ->whereBetween('created_at', [$monthStart, $monthEnd]);
                })
                ->first();

            $electricityAmount = $electricityData ? $electricityData->total_amount : 0;
            $electricityUnits = $electricityData ? $electricityData->total_units : 0;
            $washingDue = $usageCount * $washingMachineCharge;

            $totalDue = $rentDue + $washingDue + $electricityAmount;

            // Create due payment for this month
            $duePayment = \App\Models\DuePayment::create([
                'tenant_id' => $tenant->id,
                'due_date' => $dueDate,
                'due_amount' => $totalDue,
                'status' => 'unpaid',
                'rent_due' => $rentDue,
                'washing_machine_usages' => $usageCount,
                'washing_due' => $washingDue,
                'days_stayed' => $daysStayed,
                'days_in_month' => $daysInMonth,
                'move_in_date' => $moveInDate->toDateString(),
                'original_rent' => $rental->rent,
                'property_id' => $tenant->property->id,
            ]);
            $created[] = [
                'tenant_id' => $tenant->id,
                'due_date' => $dueDate,
                'due_amount' => $totalDue,
                'washing_machine_usages' => $usageCount,
                'rent_due' => $rentDue,
                'washing_due' => $washingDue,
                'days_stayed' => $daysStayed,
                'days_in_month' => $daysInMonth,
                'move_in_date' => $moveInDate->toDateString(),
                'original_rent' => $rental->rent,
                'property_id' => $tenant->property->id,
            ];
        }
        return response()->json([
            'message' => 'Due generated for tenants',
            'data' => $created
        ], 201);
    }
}
