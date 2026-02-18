<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\DailyMeterReading;
use App\Models\Property;
use App\Models\Meter;
use App\Models\Submeter;
use App\Models\Room;
use App\Models\Tenant;
use App\Models\ElectricityBilling;
use App\Models\TenantsElectricity;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Carbon\Carbon;

class DailyMeterReadingController extends Controller
{
    /**
     * Display a listing of daily meter readings for a property.
     */
    public function index(Request $request, $propertyUuid): JsonResponse
    {
        try {
            $property = Property::where('uuid', $propertyUuid)->firstOrFail();

            $date = $request->get('date', Carbon::today()->toDateString());

            $readings = DailyMeterReading::forProperty($property->id)
                ->forDate($date)
                ->with(['meter', 'submeter', 'enteredBy'])
                ->get();

            return response()->json([
                'success' => true,
                'message' => 'Daily meter readings retrieved successfully',
                'data' => [
                    'readings' => $readings,
                    'property' => $property,
                    'date' => $date
                ]
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to retrieve daily meter readings',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Get the latest daily meter readings for a property (most recent date).
     */
    /**
     * Get the latest daily meter readings for a property (most recent date).
     * If 'date' is provided, returns the latest readings BEFORE that date.
     */
    public function getLatest(Request $request, $propertyUuid): JsonResponse
    {
        try {
            $property = Property::where('uuid', $propertyUuid)->firstOrFail();
            $beforeDate = $request->get('date');

            // Get the most recent reading date for this property
            $query = DailyMeterReading::forProperty($property->id);

            if ($beforeDate) {
                $query->where('reading_date', '<', $beforeDate);
            }

            $latestDate = $query->orderBy('reading_date', 'desc')
                ->value('reading_date');

            if (!$latestDate) {
                return response()->json([
                    'success' => true,
                    'message' => 'No previous readings found for this property',
                    'data' => [
                        'readings' => [],
                        'property' => $property,
                        'date' => null
                    ]
                ]);
            }

            // Get all readings for the latest date
            $readings = DailyMeterReading::forProperty($property->id)
                ->forDate($latestDate)
                ->with(['meter', 'submeter', 'enteredBy'])
                ->get();

            return response()->json([
                'success' => true,
                'message' => 'Latest daily meter readings retrieved successfully',
                'data' => [
                    'readings' => $readings,
                    'property' => $property,
                    'date' => $latestDate
                ]
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to retrieve latest daily meter readings',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Store multiple daily meter readings in batch.
     */
    public function storeBatch(Request $request, $propertyUuid): JsonResponse
    {
        try {
            $property = Property::where('uuid', $propertyUuid)->firstOrFail();

            $validator = Validator::make($request->all(), [
                'readings' => 'required|array|min:1',
                'readings.*.meter_id' => 'nullable|exists:meters,id',
                'readings.*.submeter_id' => 'nullable|exists:submeters,id',
                'readings.*.current_reading' => 'required|numeric|min:0',
                'readings.*.previous_reading' => 'nullable|numeric|min:0',
                'readings.*.notes' => 'nullable|string',
                'reading_date' => 'required|date',
            ]);

            // Custom validation: either meter_id or submeter_id must be provided
            $validator->after(function ($validator) use ($request) {
                foreach ($request->readings as $index => $reading) {
                    if (empty($reading['meter_id']) && empty($reading['submeter_id'])) {
                        $validator->errors()->add(
                            "readings.{$index}.meter_id",
                            'Either meter_id or submeter_id must be provided.'
                        );
                    }
                    if (!empty($reading['meter_id']) && !empty($reading['submeter_id'])) {
                        $validator->errors()->add(
                            "readings.{$index}.meter_id",
                            'Cannot provide both meter_id and submeter_id.'
                        );
                    }
                }
            });

            if ($validator->fails()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Validation failed',
                    'errors' => $validator->errors()
                ], 422);
            }

            $readings = $request->readings;
            $readingDate = $request->reading_date;
            $results = [];

            DB::beginTransaction();

            try {
                foreach ($readings as $readingData) {
                    $meterId = $readingData['meter_id'];
                    $submeterId = $readingData['submeter_id'] ?? null;
                    $currentReading = $readingData['current_reading'];
                    $providedPreviousReading = $readingData['previous_reading'] ?? null;
                    $notes = $readingData['notes'] ?? null;

                    // For submeters, get the parent meter ID from the submeter
                    $actualMeterId = $meterId;
                    if ($submeterId) {
                        $submeter = Submeter::find($submeterId);
                        $actualMeterId = $submeter ? $submeter->meter_id : null;
                    }

                    // Check if reading already exists
                    $existingReading = DailyMeterReading::where('property_id', $property->id)
                        ->where('meter_id', $actualMeterId) // Can be null for submeter-only readings
                        ->where('submeter_id', $submeterId) // Can be null for main meter readings
                        ->where('reading_date', $readingDate)
                        ->first();

                    // Determine previous reading value
                    $previousReadingValue = 0;
                    if ($providedPreviousReading !== null) {
                        // Use provided previous reading
                        $previousReadingValue = $providedPreviousReading;
                    } else {
                        // Auto-calculate previous reading from database
                        $previousReading = DailyMeterReading::where('property_id', $property->id)
                            ->where('meter_id', $actualMeterId) // Can be null for submeter-only readings
                            ->where('submeter_id', $submeterId) // Can be null for main meter readings
                            ->where('reading_date', '<', $readingDate)
                            ->orderBy('reading_date', 'desc')
                            ->first();

                        $previousReadingValue = $previousReading ? $previousReading->current_reading : 0;
                    }

                    $unitsConsumed = $currentReading - $previousReadingValue;

                    if ($existingReading) {
                        // Update existing reading
                        $existingReading->update([
                            'current_reading' => $currentReading,
                            'previous_reading' => $previousReadingValue,
                            'units_consumed' => $unitsConsumed,
                            'total_amount' => $unitsConsumed * 15.00,
                            'notes' => $notes,
                        ]);

                        $results[] = [
                            'meter_id' => $actualMeterId,
                            'submeter_id' => $submeterId,
                            'action' => 'updated',
                            'reading' => $existingReading->fresh(['meter', 'submeter', 'enteredBy'])
                        ];
                    } else {
                        // Create new reading
                        $reading = DailyMeterReading::create([
                            'uuid' => Str::uuid(),
                            'property_id' => $property->id,
                            'meter_id' => $actualMeterId, // Will be null for submeter-only readings
                            'submeter_id' => $submeterId,
                            'reading_date' => $readingDate,
                            'current_reading' => $currentReading,
                            'previous_reading' => $previousReadingValue,
                            'units_consumed' => $unitsConsumed,
                            'rate_per_unit' => 15.00,
                            'total_amount' => $unitsConsumed * 15.00,
                            'entered_by' => auth()->id(), // Will be set by the system
                            'status' => 'pending',
                            'notes' => $notes,
                        ]);

                        $results[] = [
                            'meter_id' => $actualMeterId,
                            'submeter_id' => $submeterId,
                            'action' => 'created',
                            'reading' => $reading->load(['meter', 'submeter', 'enteredBy'])
                        ];
                    }
                }

                DB::commit();

                return response()->json([
                    'success' => true,
                    'message' => 'Daily meter readings saved successfully',
                    'data' => [
                        'results' => $results,
                        'property' => $property,
                        'date' => $readingDate
                    ]
                ], 201);

            } catch (\Exception $e) {
                DB::rollBack();
                throw $e;
            }

        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to save daily meter readings',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Store a newly created daily meter reading.
     */
    public function store(Request $request, $propertyUuid): JsonResponse
    {
        try {
            $property = Property::where('uuid', $propertyUuid)->firstOrFail();

            $validator = Validator::make($request->all(), [
                'meter_id' => 'required|exists:meters,id',
                'submeter_id' => 'nullable|exists:submeters,id',
                'reading_date' => 'required|date',
                'current_reading' => 'required|numeric|min:0',
                'notes' => 'nullable|string'
            ]);

            if ($validator->fails()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Validation failed',
                    'errors' => $validator->errors()
                ], 422);
            }

            Meter::findOrFail($request->meter_id);

            // Check if reading already exists for this meter and date
            $existingReading = DailyMeterReading::where('meter_id', $request->meter_id)
                ->where('reading_date', $request->reading_date)
                ->first();

            if ($existingReading) {
                // Update existing reading instead of creating new one
                $previousReading = DailyMeterReading::where('meter_id', $request->meter_id)
                    ->where('reading_date', '<', $request->reading_date)
                    ->orderBy('reading_date', 'desc')
                    ->first();

                $existingReading->update([
                    'current_reading' => $request->current_reading,
                    'previous_reading' => $previousReading ? $previousReading->current_reading : 0,
                    'notes' => $request->notes,
                ]);

                // Recalculate units consumed and total amount
                $existingReading->calculateUnitsConsumed();
                $existingReading->save();

                $existingReading->load(['meter', 'submeter', 'enteredBy']);

                return response()->json([
                    'success' => true,
                    'message' => 'Daily meter reading updated successfully',
                    'data' => [
                        'reading' => $existingReading
                    ]
                ], 200);
            }

            // Get previous reading
            $previousReading = DailyMeterReading::where('meter_id', $request->meter_id)
                ->where('reading_date', '<', $request->reading_date)
                ->orderBy('reading_date', 'desc')
                ->first();

            $reading = DailyMeterReading::create([
                'uuid' => Str::uuid(),
                'property_id' => $property->id,
                'meter_id' => $request->meter_id,
                'submeter_id' => $request->submeter_id,
                'reading_date' => $request->reading_date,
                'current_reading' => $request->current_reading,
                'previous_reading' => $previousReading ? $previousReading->current_reading : 0,
                'rate_per_unit' => 15.00,
                'entered_by' => null, // Will be set by the system
                'notes' => $request->notes,
            ]);

            // Calculate units consumed and total amount
            $reading->calculateUnitsConsumed();
            $reading->save();

            $reading->load(['meter', 'submeter', 'enteredBy']);

            return response()->json([
                'success' => true,
                'message' => 'Daily meter reading created successfully',
                'data' => [
                    'reading' => $reading
                ]
            ], 201);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to create daily meter reading',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Process daily readings and generate electricity bills.
     *
     * Logic:
     * 1. Get all pending readings for the property and date
     * 2. For main meter readings:
     *    - Main meter has both AC and non-AC units
     *    - Calculate submeter consumption for the same date (AC units only)
     *    - Calculate non-AC units = main meter - submeter consumption
     *    - Distribute non-AC units equally among ALL rooms connected to main meter
     * 3. For submeter readings (if processed independently):
     *    - Submeter has only AC units
     *    - Distribute submeter units equally among ALL rooms connected to submeter
     * 4. Generate bills for each tenant in each room
     * 5. Store in electricity_billings and tenants_electricities tables
     */
    public function processReadings(Request $request, $propertyUuid): JsonResponse
    {
        try {
            $property = Property::where('uuid', $propertyUuid)->firstOrFail();

            $date = $request->get('date', Carbon::today()->toDateString());

            DB::beginTransaction();

            // Get all pending readings for the date
            $readings = DailyMeterReading::forProperty($property->id)
                ->forDate($date)
                ->pending()
                ->with(['meter', 'submeter'])
                ->get();

            if ($readings->isEmpty()) {
                return response()->json([
                    'success' => false,
                    'message' => 'No pending readings found for this date'
                ], 400);
            }

            $processedCount = 0;
            $totalAmount = 0;

            foreach ($readings as $reading) {
                // Process the reading and generate bills
                $this->processReadingAndGenerateBills($reading);
                $processedCount++;
                $totalAmount += $reading->total_amount;
            }

            DB::commit();

            return response()->json([
                'success' => true,
                'message' => 'Daily readings processed successfully',
                'data' => [
                    'processed_count' => $processedCount,
                    'total_amount' => $totalAmount,
                    'date' => $date
                ]
            ]);
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json([
                'success' => false,
                'message' => 'Failed to process daily readings',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Process individual reading and generate electricity bills with new logic.
     */
    public function processReadingAndGenerateBills(DailyMeterReading $reading)
    {
        // Handle submeter readings differently
        if ($reading->submeter_id && $reading->submeter) {
            $this->processSubmeterReading($reading);
        } elseif ($reading->meter_id && $reading->meter) {
            $this->processMainMeterReading($reading);
        } else {
            // Skip readings without valid meter or submeter
            return;
        }
    }

    /**
     * Process submeter reading and generate bills for ALL active tenants.
     * Note: This should only be called when processing submeter readings independently.
     * When processing main meter readings, submeter consumption is handled within the main meter logic.
     *
     * Logic:
     * - Submeter has only AC units
     * - Get ALL active tenants from ALL connected rooms
     * - Distribute submeter units directly among all active tenants
     */
    private function processSubmeterReading(DailyMeterReading $reading)
    {
        $submeter = $reading->submeter;
        $connectedRooms = $submeter->connectedRooms()->get();

        if ($connectedRooms->isEmpty()) {
            return; // No rooms connected to this submeter
        }

        $acUnits = $reading->units_consumed;
        $acAmount = $acUnits * $reading->rate_per_unit;

        // Get ALL active tenants from ALL connected rooms
        $allActiveTenants = $this->getAllActiveTenantsForSubmeter($submeter, $reading->reading_date);

        if ($allActiveTenants->isEmpty()) {
            return; // No active tenants
        }

        $totalActiveTenants = $allActiveTenants->count();

        // Calculate units per tenant (distributed among ALL active tenants)
        $acUnitsPerTenant = $totalActiveTenants > 0 ? $acUnits / $totalActiveTenants : 0;

        // Update reading with AC data
        $reading->ac_units = $acUnits;
        $reading->non_ac_units = 0;
        $reading->ac_amount = $acAmount;
        $reading->non_ac_amount = 0;
        $reading->status = 'processed';
        $reading->save();

        // Generate bills for ALL active tenants (AC consumption only)
        $this->generateBillsForTenants($allActiveTenants, $reading, $acUnitsPerTenant, $reading->rate_per_unit, 'submeter_ac', $connectedRooms);
    }

    /**
     * Process main meter reading and generate bills with corrected calculation logic.
     *
     * Logic:
     * - Main meter has both AC and non-AC units
     * - Submeter has only AC units
     * - Non-AC units = Main meter - Submeter
     * - Get ALL active tenants from ALL connected rooms
     * - Distribute non-AC units directly among all active tenants
     */
    private function processMainMeterReading(DailyMeterReading $reading)
    {
        $meter = $reading->meter;
        $connectedRooms = $meter->connectedRooms()->get();

        if ($connectedRooms->isEmpty()) {
            return; // No rooms connected to this meter
        }

        $mainMeterUnits = $reading->units_consumed;

        // Calculate submeter consumption for this meter on the same date
        $submeterUnits = DailyMeterReading::where('property_id', $reading->property_id)
            ->where('reading_date', $reading->reading_date)
            ->whereNotNull('submeter_id')
            ->whereHas('submeter', function ($query) use ($meter) {
                $query->where('parent_meter_id', $meter->id);
            })
            ->sum('units_consumed');

        // Calculate non-AC units (main meter minus submeter)
        $nonAcUnits = max(0, $mainMeterUnits - $submeterUnits);

        // Get ALL active tenants from ALL connected rooms
        $allActiveTenants = $this->getAllActiveTenantsForMeter($meter, $reading->reading_date);

        if ($allActiveTenants->isEmpty()) {
            return; // No active tenants
        }

        $totalActiveTenants = $allActiveTenants->count();

        // Calculate units per tenant for non-AC consumption (distributed among ALL active tenants)
        $nonAcUnitsPerTenant = $totalActiveTenants > 0 ? $nonAcUnits / $totalActiveTenants : 0;

        // Update reading with calculated data
        $reading->ac_units = $submeterUnits;
        $reading->non_ac_units = $nonAcUnits;
        $reading->ac_amount = $submeterUnits * $reading->rate_per_unit;
        $reading->non_ac_amount = $nonAcUnits * $reading->rate_per_unit;
        $reading->status = 'processed';
        $reading->save();

        // Generate bills for ALL active tenants (non-AC consumption only)
        $this->generateBillsForTenants($allActiveTenants, $reading, $nonAcUnitsPerTenant, $reading->rate_per_unit, 'main_meter', $connectedRooms);
    }

    /**
     * Get all active tenants for a meter on a specific date.
     */
    private function getAllActiveTenantsForMeter(Meter $meter, $readingDate)
    {
        $connectedRooms = $meter->connectedRooms()->pluck('room_id');

        return Tenant::whereHas('beds', function ($query) use ($connectedRooms, $readingDate) {
            $query->whereIn('room_id', $connectedRooms)
                ->whereDate('move_in_date', '<=', $readingDate)
                ->where(function ($q) use ($readingDate) {
                    $q->whereNull('move_out_date')
                        ->orWhereDate('move_out_date', '>=', $readingDate);
                });
        })->with('beds.room')->get();
    }

    /**
     * Get all active tenants for a submeter on a specific date.
     */
    private function getAllActiveTenantsForSubmeter(Submeter $submeter, $readingDate)
    {
        $connectedRooms = $submeter->connectedRooms()->pluck('room_id');

        return Tenant::whereHas('beds', function ($query) use ($connectedRooms, $readingDate) {
            $query->whereIn('room_id', $connectedRooms)
                ->whereDate('move_in_date', '<=', $readingDate)
                ->where(function ($q) use ($readingDate) {
                    $q->whereNull('move_out_date')
                        ->orWhereDate('move_out_date', '>=', $readingDate);
                });
        })->with('beds.room')->get();
    }

    /**
     * Generate electricity bills for tenants and create tenant electricity records.
     * Groups tenants by ID to avoid duplicates and uses the correct room for each tenant on the billing date.
     */
    private function generateBillsForTenants($tenants, DailyMeterReading $reading, $unitsPerTenant, $ratePerUnit, $billingType, $connectedRooms = null)
    {
        // Group tenants by ID to avoid duplicates
        $uniqueTenants = $tenants->unique('id');

        $amountPerTenant = $unitsPerTenant * $ratePerUnit;
        $billingDate = $reading->reading_date;

        foreach ($uniqueTenants as $tenant) {
            // Get the tenant's room active on the billing date using a database query
            $roomQuery = $tenant->beds()
                ->whereNotNull('room_id')
                ->whereDate('move_in_date', '<=', $billingDate)
                ->where(function ($q) use ($billingDate) {
                    $q->whereNull('move_out_date')
                        ->orWhereDate('move_out_date', '>=', $billingDate);
                })
                ->with('room');

            // Filter by connected rooms if provided
            if ($connectedRooms && $connectedRooms->count() > 0) {
                $roomIds = $connectedRooms->pluck('room_id')->toArray();
                $roomQuery->whereIn('room_id', $roomIds);
            }

            $activeBed = $roomQuery->first();

            if (!$activeBed || !$activeBed->room) {
                continue; // Skip if no active bed/room found for this date
            }

            $currentRoom = $activeBed->room;

            // Create ElectricityBilling record
            ElectricityBilling::create([
                'uuid' => Str::uuid(),
                'property_id' => $reading->property_id,
                'meter_id' => $reading->meter_id,
                'submeter_id' => $reading->submeter_id,
                'tenant_id' => $tenant->id,
                'room_id' => $currentRoom->id,
                'daily_reading_id' => $reading->id,
                'billing_date' => $reading->reading_date,
                'units_consumed' => $unitsPerTenant,
                'rate_per_unit' => $ratePerUnit,
                'amount_per_tenant' => $amountPerTenant,
                'billing_type' => $billingType,
            ]);

            // Create TenantsElectricity record
            TenantsElectricity::create([
                'electricity_id' => null, // Nullable as requested
                'tenant_id' => $tenant->id,
                'unit_consumed' => $unitsPerTenant,
                'bill' => $amountPerTenant,
                'daily_reading_id' => $reading->id,
                'room_id' => $currentRoom->id,
                'billing_date' => $reading->reading_date,
            ]);
        }
    }

    /**
     * Generate electricity bills for a room and create tenant electricity records.
     * @deprecated Use generateBillsForTenants instead
     */
    private function generateBillsForRoom(Room $room, DailyMeterReading $reading, $units, $ratePerUnit, $billingType)
    {
        // Get active tenants for this room on the billing date
        $tenants = Tenant::whereHas('beds', function ($query) use ($room, $reading) {
            $query->where('room_id', $room->id)
                ->whereDate('move_in_date', '<=', $reading->reading_date)
                ->where(function ($q) use ($reading) {
                    $q->whereNull('move_out_date')
                        ->orWhereDate('move_out_date', '>=', $reading->reading_date);
                });
        })->get();

        if ($tenants->isEmpty()) {
            return; // No active tenants, skip billing
        }

        // Divide the room's total units and amount among active tenants
        $amountPerTenant = ($units * $ratePerUnit) / $tenants->count();
        $unitsPerTenant = $units / $tenants->count();

        foreach ($tenants as $tenant) {
            // Create ElectricityBilling record
            ElectricityBilling::create([
                'uuid' => Str::uuid(),
                'property_id' => $reading->property_id,
                'meter_id' => $reading->meter_id,
                'submeter_id' => $reading->submeter_id,
                'tenant_id' => $tenant->id,
                'room_id' => $room->id,
                'daily_reading_id' => $reading->id,
                'billing_date' => $reading->reading_date,
                'units_consumed' => $unitsPerTenant,
                'rate_per_unit' => $ratePerUnit,
                'amount_per_tenant' => $amountPerTenant,
                'billing_type' => $billingType,
            ]);

            // Create TenantsElectricity record
            TenantsElectricity::create([
                'electricity_id' => null, // Nullable as requested
                'tenant_id' => $tenant->id,
                'unit_consumed' => $unitsPerTenant,
                'bill' => $amountPerTenant,
                'daily_reading_id' => $reading->id,
                'room_id' => $room->id,
                'billing_date' => $reading->reading_date,
            ]);
        }
    }

    /**
     * Get reading summary for a property.
     */
    public function getSummary(Request $request, $propertyUuid): JsonResponse
    {
        try {
            $property = Property::where('uuid', $propertyUuid)->firstOrFail();

            $date = $request->get('date', Carbon::today()->toDateString());

            $summary = DailyMeterReading::forProperty($property->id)
                ->forDate($date)
                ->selectRaw('
                    COUNT(*) as total_readings,
                    COALESCE(SUM(units_consumed), 0) as total_units,
                    COALESCE(SUM(total_amount), 0) as total_amount,
                    COALESCE(SUM(ac_units), 0) as ac_units,
                    COALESCE(SUM(non_ac_units), 0) as non_ac_units,
                    COALESCE(SUM(ac_amount), 0) as ac_amount,
                    COALESCE(SUM(non_ac_amount), 0) as non_ac_amount
                ')
                ->first();

            // Ensure summary object has default values if no records found
            if (!$summary || $summary->total_readings == 0) {
                $summary = (object) [
                    'total_readings' => 0,
                    'total_units' => 0,
                    'total_amount' => 0,
                    'ac_units' => 0,
                    'non_ac_units' => 0,
                    'ac_amount' => 0,
                    'non_ac_amount' => 0
                ];
            }

            return response()->json([
                'success' => true,
                'message' => 'Reading summary retrieved successfully',
                'data' => [
                    'summary' => $summary,
                    'date' => $date
                ]
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to retrieve reading summary',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Get detailed daily meter readings report with filters.
     */
    public function getDetailedReport(Request $request): JsonResponse|\Symfony\Component\HttpFoundation\StreamedResponse
    {
        try {
            $propertyId = $request->get('property_id');
            $startDate = $request->get('start_date');
            $endDate = $request->get('end_date');
            $download = $request->get('download') === 'true';

            $query = "
                SELECT 
                    dmr.*,
                    p.name AS property_name,
                    u.name AS entered_by_name,
                    (
                        SELECT GROUP_CONCAT(r.name SEPARATOR ', ')
                        FROM meter_room_connections mrc
                        JOIN rooms r ON r.id = mrc.room_id
                        WHERE mrc.is_active = 1
                        AND (
                            (dmr.submeter_id IS NOT NULL AND mrc.meterable_id = dmr.submeter_id AND mrc.meterable_type = 'App\\\\Models\\\\Submeter')
                            OR
                            (dmr.submeter_id IS NULL AND mrc.meterable_id = dmr.meter_id AND mrc.meterable_type = 'App\\\\Models\\\\Meter')
                        )
                    ) AS connected_rooms
                FROM daily_meter_readings dmr
                JOIN properties p 
                    ON p.id = dmr.property_id
                LEFT JOIN users u 
                    ON u.id = dmr.entered_by
                WHERE 1=1
            ";

            $bindings = [];

            if ($propertyId) {
                $query .= " AND dmr.property_id = ?";
                $bindings[] = $propertyId;
            }

            if ($startDate) {
                $query .= " AND dmr.reading_date >= ?";
                $bindings[] = $startDate;
            }

            if ($endDate) {
                $query .= " AND dmr.reading_date <= ?";
                $bindings[] = $endDate;
            }

            $query .= " ORDER BY dmr.property_id ASC, dmr.reading_date DESC";

            $readings = DB::select($query, $bindings);

            if ($download) {
                $headers = [
                    'Content-Type' => 'text/csv',
                    'Content-Disposition' => 'attachment; filename="daily_meter_readings_report.csv"',
                    'Pragma' => 'no-cache',
                    'Cache-Control' => 'must-revalidate, post-check=0, pre-check=0',
                    'Expires' => '0',
                ];

                $callback = function () use ($readings) {
                    $file = fopen('php://output', 'w');

                    // Header row
                    fputcsv($file, [
                        'Property Name',
                        'Date',
                        'Meter ID',
                        'Submeter ID',
                        'Current Reading',
                        'Previous Reading',
                        'Units Consumed',
                        'Total Amount',
                        'Entered By',
                        'Status'
                    ]);

                    foreach ($readings as $row) {
                        fputcsv($file, [
                            $row->property_name,
                            $row->reading_date,
                            $row->meter_id,
                            $row->submeter_id,
                            $row->current_reading,
                            $row->previous_reading,
                            $row->units_consumed,
                            $row->total_amount,
                            $row->entered_by_name ?? 'System',
                            $row->status
                        ]);
                    }
                    fclose($file);
                };

                return response()->stream($callback, 200, $headers);
            }

            return response()->json([
                'success' => true,
                'message' => 'Report retrieved successfully',
                'data' => $readings
            ]);

        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to generate report',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Get readings for a specific meter.
     */
    public function getMeterReadings(Request $request, $meterUuid): JsonResponse
    {
        try {
            $meter = Meter::where('uuid', $meterUuid)->firstOrFail();

            $date = $request->get('date', Carbon::today()->toDateString());

            $readings = DailyMeterReading::where('meter_id', $meter->id)
                ->forDate($date)
                ->with(['meter', 'submeter', 'enteredBy'])
                ->get();

            return response()->json([
                'success' => true,
                'message' => 'Meter readings retrieved successfully',
                'data' => [
                    'readings' => $readings,
                    'meter' => $meter,
                    'date' => $date
                ]
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to retrieve meter readings',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Get readings for a specific submeter.
     */
    public function getSubmeterReadings(Request $request, $submeterUuid): JsonResponse
    {
        try {
            $submeter = Submeter::where('uuid', $submeterUuid)->firstOrFail();

            $date = $request->get('date', Carbon::today()->toDateString());

            $readings = DailyMeterReading::where('submeter_id', $submeter->id)
                ->forDate($date)
                ->with(['meter', 'submeter', 'enteredBy'])
                ->get();

            return response()->json([
                'success' => true,
                'message' => 'Submeter readings retrieved successfully',
                'data' => [
                    'readings' => $readings,
                    'submeter' => $submeter,
                    'date' => $date
                ]
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to retrieve submeter readings',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Update an existing reading.
     */
    public function update(Request $request, $readingUuid): JsonResponse
    {
        try {
            $reading = DailyMeterReading::where('uuid', $readingUuid)->firstOrFail();

            $validator = Validator::make($request->all(), [
                'current_reading' => 'required|numeric|min:0',
                'notes' => 'nullable|string'
            ]);

            if ($validator->fails()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Validation failed',
                    'errors' => $validator->errors()
                ], 422);
            }

            // Get previous reading for recalculation
            $previousReading = DailyMeterReading::where('meter_id', $reading->meter_id)
                ->where('reading_date', '<', $reading->reading_date)
                ->orderBy('reading_date', 'desc')
                ->first();

            $reading->update([
                'current_reading' => $request->current_reading,
                'previous_reading' => $previousReading ? $previousReading->current_reading : 0,
                'notes' => $request->notes,
            ]);

            // Recalculate units consumed and total amount
            $reading->calculateUnitsConsumed();
            $reading->save();

            $reading->load(['meter', 'submeter', 'enteredBy']);

            return response()->json([
                'success' => true,
                'message' => 'Reading updated successfully',
                'data' => [
                    'reading' => $reading
                ]
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to update reading',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Delete a reading.
     */
    public function destroy($readingUuid): JsonResponse
    {
        try {
            $reading = DailyMeterReading::where('uuid', $readingUuid)->firstOrFail();
            $reading->delete();

            return response()->json([
                'success' => true,
                'message' => 'Reading deleted successfully'
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to delete reading',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Get readings grouped by room for a property.
     */
    public function getRoomReadings(Request $request, $propertyUuid): JsonResponse
    {
        try {
            $property = Property::where('uuid', $propertyUuid)->firstOrFail();
            $date = $request->get('date', Carbon::today()->toDateString());

            // Get all readings for the property and date
            $readings = DailyMeterReading::where('property_id', $property->id)
                ->whereDate('reading_date', $date)
                ->with(['meter', 'submeter'])
                ->get();

            // Get room connections for these readings
            $meterIds = $readings->pluck('meter_id')->unique();
            $submeterIds = $readings->whereNotNull('submeter_id')->pluck('submeter_id')->unique();

            // Get room connections for main meters (only if meter_id is not null)
            $mainMeterConnections = collect();
            if ($meterIds->isNotEmpty()) {
                $mainMeterConnections = DB::table('meter_room_connections')
                    ->whereIn('meterable_id', $meterIds->filter())
                    ->where('meterable_type', 'App\\Models\\Meter')
                    ->where('meter_room_connections.is_active', true)
                    ->join('rooms', 'meter_room_connections.room_id', '=', 'rooms.id')
                    ->select(
                        'meter_room_connections.meterable_id as meter_id',
                        'rooms.id as room_id',
                        'rooms.name as room_name',
                        'rooms.id as room_number', // Use room ID as room number since room_number doesn't exist
                        'rooms.is_ac'
                    )
                    ->get();
            }

            // Get room connections for submeters (only if submeter_id is not null)
            $submeterConnections = collect();
            if ($submeterIds->isNotEmpty()) {
                $submeterConnections = DB::table('meter_room_connections')
                    ->whereIn('meterable_id', $submeterIds->filter())
                    ->where('meterable_type', 'App\\Models\\Submeter')
                    ->where('meter_room_connections.is_active', true)
                    ->join('rooms', 'meter_room_connections.room_id', '=', 'rooms.id')
                    ->select(
                        'meter_room_connections.meterable_id as submeter_id',
                        'rooms.id as room_id',
                        'rooms.name as room_name',
                        'rooms.id as room_number', // Use room ID as room number since room_number doesn't exist
                        'rooms.is_ac'
                    )
                    ->get();
            }

            // Combine all connections
            $allConnections = $mainMeterConnections->concat($submeterConnections);

            // Create room readings data
            $roomReadings = [];
            foreach ($readings as $reading) {
                // Skip readings without valid meter or submeter relationships
                if (!$reading->meter && !$reading->submeter) {
                    continue;
                }

                $connections = collect();
                if ($reading->meter_id) {
                    $connections = $allConnections->where('meter_id', $reading->meter_id);
                }
                if ($reading->submeter_id) {
                    $connections = $allConnections->where('submeter_id', $reading->submeter_id);
                }

                foreach ($connections as $connection) {
                    $roomReadings[] = [
                        'id' => $reading->id,
                        'uuid' => $reading->uuid,
                        'room_id' => $connection->room_id,
                        'room_name' => $connection->room_name,
                        'room_number' => $connection->room_number,
                        'meter_id' => $reading->meter_id,
                        'submeter_id' => $reading->submeter_id,
                        'meter_name' => $reading->meter ? $reading->meter->name : null,
                        'submeter_name' => $reading->submeter ? $reading->submeter->name : null,
                        'current_reading' => $reading->current_reading,
                        'previous_reading' => $reading->previous_reading,
                        'units_consumed' => $reading->units_consumed,
                        'total_amount' => $reading->total_amount,
                        'reading_date' => $reading->reading_date,
                        'notes' => $reading->notes,
                        'is_ac' => $connection->is_ac,
                    ];
                }
            }

            return response()->json([
                'success' => true,
                'message' => 'Room readings retrieved successfully',
                'data' => [
                    'readings' => $roomReadings,
                    'property' => $property,
                    'date' => $date
                ]
            ]);
        } catch (\Exception $e) {
            \Log::error('Room readings error: ' . $e->getMessage(), [
                'property_uuid' => $propertyUuid,
                'date' => $request->get('date'),
                'trace' => $e->getTraceAsString()
            ]);

            return response()->json([
                'success' => false,
                'message' => 'Failed to retrieve room readings',
                'error' => $e->getMessage()
            ], 500);
        }
    }
}
