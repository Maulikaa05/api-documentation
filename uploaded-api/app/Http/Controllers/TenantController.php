<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use App\Models\Tenant;
use App\Models\TenantBed;
use App\Models\TenantRental;
use App\Models\TenantPayment;
use App\Models\Property;
use App\Models\Room;
use App\Models\Bed;
use App\Models\Floor;
use App\Models\PaymentDetail;
use App\Models\TenantRegistration;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Request as SymfonyRequest;

class TenantController extends Controller
{

    public function add(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'mobile' => 'required|string|max:15|unique:tenants,mobile',
            'email' => 'nullable|email|max:255|unique:tenants,email',
            'address' => 'nullable|string|max:500',
            'occupation' => 'nullable|string|max:255',
            'blood_group' => 'nullable|string|max:5',
            'emergency_contact' => 'nullable|string|max:15',
            'parent_contact_number' => 'nullable|string|max:15',
            'student_or_working' => 'nullable|string|max:50',
            'work_place' => 'nullable|string|max:255',
            'dob' => 'nullable|date',
            'photo' => 'nullable|image|mimes:jpg,jpeg,png|max:2048',
            'aadhar' => 'nullable|image|mimes:jpg,jpeg,png,pdf|max:2048',
        ]);

        // Store privately
        if ($request->hasFile('photo')) {
            $validated['photo'] = $request->file('photo')->store('tenants/photos', 'public');
        }

        if ($request->hasFile('aadhar')) {
            $validated['aadhar'] = $request->file('aadhar')->store('tenants/aadhars', 'public');
        }

        $tenant = Tenant::create($validated);

        // Create user entry with tenant_id
        User::create([
            'name' => $tenant->name,
            'mobile' => $tenant->mobile,
            'email' => $tenant->email ?? null,
            'password' => bcrypt($tenant->mobile),
            'role' => 'tenant',
            'tenant_id' => $tenant->id
        ]);

        return response()->json([
            'message' => 'Tenant added successfully',
            'tenant' => $tenant,
        ], 201);
    }

    public function store(Request $request)
    {
        $uuid = $request->route('uuid');
        $bed_id = $request->route('bed_id');

        $bed = Bed::where('id', $bed_id)->firstOrFail();

        // Step 1: Validate Property, Room, and Bed
        $property = Property::where('uuid', $uuid)->firstOrFail();
        $room = $bed->room;
        $floor = Floor::where('id', $room->floor_id)->firstOrFail();

        // Ensure the Floor belongs to the given Property
        if ($floor->property_id !== $property->id) {
            return response()->json(['error' => 'Room does not belong to this property'], 400);
        }

        // Step 2: Check if the bed is already occupied
        if (TenantBed::where('bed_id', $bed->id)->where('move_out_date', null)->exists()) {
            return response()->json(['error' => 'Bed is already occupied'], 400);
        }

        // Step 3: Validate Input
        $validated = $request->validate([
            // Tenant details
            'name' => 'required|string',
            'mobile' => 'required|string|unique:tenants,mobile',
            'gender' => 'required',
            'occupation' => 'required|string|max:255',
            'email' => 'nullable|email|max:255',
            'address' => 'nullable|string|max:500',
            'blood_group' => 'nullable|string|max:5',
            'emergency_contact' => 'nullable|string|max:15',
            'parent_contact_number' => 'nullable|string|max:15',
            'student_or_working' => 'nullable|string|max:50',
            'work_place' => 'nullable|string|max:255',
            'dob' => 'nullable',
            'photo' => 'nullable|image|mimes:jpg,jpeg,png,pdf',
            'aadhar' => 'nullable|image|mimes:jpg,jpeg,png,pdf',

            // Rental details
            'rental_type' => 'required',
            'rent' => 'required|numeric|min:0',
            'maintenance' => 'nullable|numeric|min:0',
            'security_deposit' => 'nullable|numeric|min:0',
            'agreement_start_date' => 'required|date',
            'move_in_date' => 'nullable|string',
            'agreement_duration' => 'required',
            'lock_in_period' => 'nullable|integer|min:0',
            'notice_period' => 'nullable|integer|min:0',

            'paid_advance' => 'nullable|numeric|min:0',
            'paid_registration_fees' => 'nullable|numeric|min:0',
            'paid_rent' => 'nullable|numeric|min:0',

            // Initial Payment
            'amount_paid' => 'required|numeric|min:0',
            'payment_date' => 'nullable'
        ]);

        // Step 4: Store Data in Transaction
        DB::transaction(function () use ($validated, $property, $floor, $room, $bed, $request) {
            // Handle file uploads
            $photoPath = null;
            $aadharPath = null;

            if ($request->hasFile('photo')) {
                $photoPath = $request->file('photo')->store('tenants/photos', 'public');
            }

            if ($request->hasFile('aadhar')) {
                $aadharPath = $request->file('aadhar')->store('tenants/aadhars', 'public');
            }

            // Create Tenant
            $tenant = Tenant::create([
                'name' => $validated['name'],
                'mobile' => $validated['mobile'],
                'gender' => $validated['gender'],
                'occupation' => $validated['occupation'],
                'email' => $validated['email'],
                'address' => $validated['address'],
                'property_id' => $property->id,
                'blood_group' => $validated['blood_group'],
                'emergency_contact' => $validated['emergency_contact'],
                'parent_contact_number' => $validated['parent_contact_number'],
                'student_or_working' => $validated['student_or_working'],
                'work_place' => $validated['work_place'] ?? null,
                'dob' => $validated['dob'],
                'photo' => $photoPath,
                'aadhar' => $aadharPath,
            ]);

            $moveInDate = Carbon::parse($validated['move_in_date']);

            $paymentMode = $request->input('payment_mode', 'cash');
            $isCash = $paymentMode === 'cash';
            $token = $isCash ? 'PAY-' . strtoupper(uniqid()) : 'ONLINEPAY-' . strtoupper(uniqid());

            // Determine status based on payment mode
            $bedStatus = $isCash ? 'Pending Approval' : ($moveInDate->isToday() || $moveInDate->lessThan(Carbon::today()) ? 'Occupied' : 'Upcoming');

            // Assign Tenant to Property, Floor, Room, and Bed
            TenantBed::create([
                'tenant_id' => $tenant->id,
                'property_id' => $property->id,
                'floor_id' => $floor->id,
                'room_id' => $room->id,
                'bed_id' => $bed->id,
                'move_in_date' => $validated['move_in_date'],
            ]);

            // Create Rental Agreement
            TenantRental::create([
                'tenant_id' => $tenant->id,
                'rental_type' => $validated['rental_type'],
                'rent' => $validated['rent'],
                'maintenance' => $validated['maintenance'],
                'security_deposit' => $validated['security_deposit'],
                'agreement_start_date' => $validated['agreement_start_date'],
                'move_in_date' => $validated['move_in_date'],
                'agreement_duration' => $validated['agreement_duration'],
                'lock_in_period' => $validated['lock_in_period'],
                'notice_period' => $validated['notice_period']
            ]);

            // Record Initial Payment
            $tenantPayment = TenantPayment::create([
                'tenant_id' => $tenant->id,
                'amount_paid' => $validated['amount_paid'],
                'payment_date' => $validated['agreement_start_date'],
                'status' => 'pending',
                'token' => $token
            ]);

            if ($token) {
                // For token response later
                $request->attributes->set('payment_token', $token);
            }

            User::create([
                'name' => $tenant->name,
                'mobile' => $tenant->mobile,
                'email' => $validated['email'],
                'password' => bcrypt($validated['mobile']),
                'role' => 'tenant',
                'tenant_id' => $tenant->id
            ]);

            $bed->update(['occupancy_status' => 'occupied']);

            // Add Tenant Registration
            TenantRegistration::create([
                'tenant_id' => $tenant->id,
                'paid_rent' => $validated['paid_rent'],
                'paid_advance' => $validated['paid_advance'] ?? 0,
                'total_amount' => $validated['amount_paid'] ?? 0,
                'registration_fees' => $validated['paid_registration_fees'] ?? 0,
                'due' => $validated['due'] ?? 0,
                'paid_date' => $validated['agreement_start_date'],
            ]);

            PaymentDetail::create([
                'tenant_payment_id' => $tenantPayment->id,
                'tenant_id' => $tenant->id,
                'property_id' => $property->id,
                'amount_paid' => $validated['amount_paid'],
                'payment_date' => $validated['agreement_start_date'],
                'payment_mode' => $paymentMode,
                'utr_or_reference_number' => $request->input('utr_or_reference_number', null),
                'received_by' => $request->input('received_by', 'system'),
                'remarks' => $request->input('remarks', null),
            ]);
        });

        return response()->json([
            'message' => 'Tenant, rental agreement, and payment recorded successfully!',
            'property' => $property,
            'floor' => $floor,
            'room' => $room,
            'bed' => $bed,
            'token' => $request->attributes->get('payment_token')
        ], 201);
    }


    public function assignTenantToBed(Request $request, $uuid, $bed_id, $tenant_id)
    {
        // Load bed with all relations up to property
        $bed = Bed::with('room.floor.property')->findOrFail($bed_id);

        // Confirm bed belongs to the given property
        if ($bed->property->uuid != $uuid) {
            return response()->json(['error' => 'Bed does not belong to the specified property.'], 400);
        }

        // Check if bed is already occupied
        if (TenantBed::where('bed_id', $bed_id)->where('move_out_date', null)->exists()) {
            return response()->json(['error' => 'Bed is already occupied'], 400);
        }

        $tenant = Tenant::findOrFail($tenant_id);

        // Validate input - including all fields from store method except tenant and user related fields
        $validated = $request->validate([
            'rental_type' => 'required|in:monthly,one-day,daily',
            'rent' => 'required|numeric|min:0',
            'maintenance' => 'nullable|numeric|min:0',
            'security_deposit' => 'nullable|numeric|min:0',
            'agreement_start_date' => 'required|date',
            'move_in_date' => 'required|date',
            'agreement_duration' => 'required|integer|min:1',
            'lock_in_period' => 'nullable|integer|min:0',
            'notice_period' => 'nullable|integer|min:0',
            'amount_paid' => 'required|numeric|min:0',
            'payment_date' => 'required|date',
            'paid_rent' => 'nullable|numeric|min:0',
            'paid_advance' => 'nullable|numeric|min:0',
            'paid_registration_fees' => 'nullable|numeric|min:0',
            'due' => 'nullable|numeric|min:0',
            'payment_mode' => 'nullable|string',
            'utr_or_reference_number' => 'nullable|string',
            'received_by' => 'nullable|string',
            'remarks' => 'nullable|string'
        ]);

        DB::transaction(function () use ($validated, $tenant, $bed, $request) {
            $moveInDate = Carbon::parse($validated['move_in_date']);

            $paymentMode = $request->input('payment_mode', 'cash');
            $isCash = $paymentMode === 'cash';
            $token = $isCash ? 'PAY-' . strtoupper(uniqid()) : 'ONLINEPAY-' . strtoupper(uniqid());

            // Determine status based on payment mode
            $bedStatus = $isCash ? 'Pending Approval' : ($moveInDate->isToday() || $moveInDate->lessThan(Carbon::today()) ? 'Occupied' : 'Upcoming');

            // Assign Tenant to Property, Floor, Room, and Bed
            TenantBed::create([
                'tenant_id' => $tenant->id,
                'property_id' => $bed->room->floor->property->id,
                'floor_id' => $bed->room->floor->id,
                'room_id' => $bed->room->id,
                'bed_id' => $bed->id,
                'move_in_date' => $validated['move_in_date'],
            ]);

            // Create Rental Agreement
            TenantRental::create([
                'tenant_id' => $tenant->id,
                'rental_type' => $validated['rental_type'],
                'rent' => $validated['rent'],
                'maintenance' => $validated['maintenance'],
                'security_deposit' => $validated['security_deposit'],
                'agreement_start_date' => $validated['agreement_start_date'],
                'move_in_date' => $validated['move_in_date'],
                'agreement_duration' => $validated['agreement_duration'],
                'lock_in_period' => $validated['lock_in_period'],
                'notice_period' => $validated['notice_period']
            ]);

            // Record Initial Payment
            $tenantPayment = TenantPayment::create([
                'tenant_id' => $tenant->id,
                'amount_paid' => $validated['amount_paid'],
                'payment_date' => $validated['payment_date'],
                'status' => 'pending',
                'token' => $token
            ]);

            if ($token) {
                $request->attributes->set('payment_token', $token);
            }

            // Update bed occupancy status
            $bed->update(['occupancy_status' => 'occupied']);

            // Add Tenant Registration
            TenantRegistration::create([
                'tenant_id' => $tenant->id,
                'paid_rent' => $validated['paid_rent'] ?? 0,
                'paid_advance' => $validated['paid_advance'] ?? 0,
                'total_amount' => $validated['amount_paid'] ?? 0,
                'registration_fees' => $validated['paid_registration_fees'] ?? 0,
                'due' => $validated['due'] ?? 0,
                'paid_date' => $validated['agreement_start_date'],
            ]);

            // Create Payment Detail
            PaymentDetail::create([
                'tenant_payment_id' => $tenantPayment->id,
                'tenant_id' => $tenant->id,
                'property_id' => $bed->room->floor->property->id,
                'amount_paid' => $validated['amount_paid'],
                'payment_date' => $validated['payment_date'],
                'payment_mode' => $request->input('payment_mode', 'unknown'),
                'utr_or_reference_number' => $request->input('utr_or_reference_number', null),
                'received_by' => $request->input('received_by', 'system'),
                'remarks' => $request->input('remarks', null),
            ]);

            // Ensure user has tenant_id set
            $user = User::where('tenant_id', $tenant->id)->first();
            if (!$user) {
                // Try to find user by mobile
                $user = User::where('mobile', $tenant->mobile)
                    ->where('role', 'tenant')
                    ->first();

                if ($user) {
                    // Update existing user with tenant_id
                    $user->update(['tenant_id' => $tenant->id]);
                } else {
                    // Create new user if doesn't exist
                    User::create([
                        'name' => $tenant->name,
                        'mobile' => $tenant->mobile,
                        'email' => $tenant->email ?? null,
                        'password' => bcrypt($tenant->mobile),
                        'role' => 'tenant',
                        'tenant_id' => $tenant->id
                    ]);
                }
            }
        });

        return response()->json([
            'message' => 'Tenant successfully assigned to bed with all rental and payment details.',
            'tenant_id' => $tenant->id,
            'bed_id' => $bed->id,
            'token' => $request->attributes->get('payment_token')
        ], 201);
    }


    public function tenantsList(Request $request)
    {
        $uuid = $request->route('uuid');
        $property = Property::where('uuid', $uuid)->firstOrFail();

        $tenants = Tenant::with([
            'beds.property',
            'beds.room',
            'beds.bed',
            'rentals',
            'payments.paymentDetails',
            'registrations',
        ])->where('property_id', $property->id)->get();

        return response()->json([
            'status' => 'success',
            'data' => $tenants
        ], 200);
    }

    public function tenantsListLimited(Request $request)
    {
        $uuid = $request->route('uuid');
        $property = Property::where('uuid', $uuid)->firstOrFail();

        $tenants = Tenant::with([
            'beds.property',
            'beds.room',
            'rentals',
            'payments'
        ])->get();

        // Transform tenants into desired format
        $transformedTenants = $tenants->map(function ($tenant) {
            $bed = $tenant->beds->first();
            $roomNo = optional($bed->room)->room_no;
            $bedNo = $bed?->bed_no;
            $propertyName = optional($bed->property)->name;

            $tillDate = optional($tenant->rentals->last())->end_date
                ? \Carbon\Carbon::parse($tenant->rentals->last()->end_date)->format('d-m-Y')
                : null;

            return [
                'id' => (string) $tenant->id,
                'name' => $tenant->name,
                'roomNo' => $roomNo,
                'bedNo' => $bedNo,
                'tillDate' => $tillDate,
                'propertyName' => $propertyName,
            ];
        });

        return response()->json([
            'status' => 'success',
            'data' => $transformedTenants,
        ], 200);
    }

    public function show(Request $request)
    {
        $uuid = $request->route('uuid');
        $tenant_id = $request->route('tenant_id');

        $property = Property::where('uuid', $uuid)->firstOrFail();

        $tenant = Tenant::with([
            'beds.property',
            'beds.room',
            'rentals',
            'payments.paymentDetails',
        ])->where('id', $tenant_id)->firstOrFail();

        return response()->json([
            'status' => 'success',
            'data' => $tenant
        ], 200);
    }
    public function getTenantByBed($bedId)
    {
        $tenant = TenantBed::where('bed_id', $bedId)->firstOrFail();
        return response()->json([
            "id" => $tenant->tenant_id,
        ]);
    }

    public function updateMoveInDate(Request $request)
    {
        $uuid = $request->route('uuid');
        $tenant_id = $request->route('tenant_id');

        $validated = $request->validate([
            'move_in_date' => 'required|date',
        ]);

        $property = Property::where('uuid', $uuid)->firstOrFail();

        $tenantBed = TenantBed::where('tenant_id', $tenant_id)
            ->where('property_id', $property->id)
            ->firstOrFail();

        $tenantBed->update([
            'move_in_date' => $validated['move_in_date']
        ]);

        return response()->json([
            'status' => 'success',
            'message' => 'Move-in date updated successfully',
            'data' => [
                'move_in_date' => $validated['move_in_date']
            ]
        ], 200);
    }

    public function getTenantsWithoutBeds(Request $request)
    {

        // Get all tenants that don't have an active bed assignment
        $tenantsWithoutBeds = Tenant::whereDoesntHave('beds', function ($query) {
            $query->whereNull('move_out_date');
        })->get();

        // Transform tenants into desired format
        $transformedTenants = $tenantsWithoutBeds->map(function ($tenant) {
            return [
                'id' => (string) $tenant->id,
                'name' => $tenant->name,
                'mobile' => $tenant->mobile,
                'email' => $tenant->email,
                'gender' => $tenant->gender,
                'occupation' => $tenant->occupation,
                'address' => $tenant->address,
                'blood_group' => $tenant->blood_group,
                'emergency_contact' => $tenant->emergency_contact,
                'parent_contact_number' => $tenant->parent_contact_number,
                'student_or_working' => $tenant->student_or_working,
                'work_place' => $tenant->work_place,
                'dob' => $tenant->dob,
            ];
        });

        return response()->json([
            'status' => 'success',
            'data' => $transformedTenants,
        ], 200);
    }

    public function updateRegistrationFees(Request $request)
    {
        $uuid = $request->route('uuid');
        $tenant_id = $request->route('tenant_id');

        $validated = $request->validate([
            'registration_fees' => 'required|numeric|min:0',
            'payment_mode' => 'nullable|string',
            'utr_or_reference_number' => 'nullable|string',
            'received_by' => 'nullable|string',
            'remarks' => 'nullable|string'
        ]);

        $property = Property::where('uuid', $uuid)->firstOrFail();

        // Find the tenant registration record for this tenant and property
        $tenantRegistration = TenantRegistration::where('tenant_id', $tenant_id)
            ->whereHas('tenant', function ($query) use ($property) {
                $query->where('property_id', $property->id);
            })
            ->first();

        if (!$tenantRegistration) {
            return response()->json([
                'status' => 'error',
                'message' => 'Tenant registration record not found'
            ], 404);
        }

        $oldRegistrationFees = $tenantRegistration->registration_fees ?? 0;
        $newRegistrationFees = $validated['registration_fees'];
        $feeDifference = $newRegistrationFees - $oldRegistrationFees;

        // Find existing payment records for this tenant and property
        $existingPayment = TenantPayment::where('tenant_id', $tenant_id)
            ->where('payment_date', $tenantRegistration->paid_date)
            ->where('status', 'paid')
            ->first();

        DB::transaction(function () use ($validated, $tenantRegistration, $tenant_id, $property, $feeDifference, $request, $existingPayment) {
            // Update only the registration fees and adjust total amount
            $tenantRegistration->update([
                'registration_fees' => $validated['registration_fees'],
                'total_amount' => $tenantRegistration->total_amount + $feeDifference
            ]);



            if ($existingPayment) {
                // Update existing payment record
                $existingPayment->update([
                    'amount_paid' => $existingPayment->amount_paid + $feeDifference
                ]);

                // Update existing payment detail record
                $existingPaymentDetail = PaymentDetail::where('tenant_payment_id', $existingPayment->id)
                    ->where('tenant_id', $tenant_id)
                    ->where('property_id', $property->id)
                    ->first();

                if ($existingPaymentDetail) {
                    $existingPaymentDetail->update([
                        'amount_paid' => $existingPaymentDetail->amount_paid + $feeDifference,
                        'payment_mode' => $request->input('payment_mode', $existingPaymentDetail->payment_mode),
                        'utr_or_reference_number' => $request->input('utr_or_reference_number', $existingPaymentDetail->utr_or_reference_number),
                        'received_by' => $request->input('received_by', $existingPaymentDetail->received_by),
                        'remarks' => $request->input('remarks', $existingPaymentDetail->remarks . ' (Registration fees correction)'),
                    ]);
                } else {
                    // Create new payment detail if none exists
                    PaymentDetail::create([
                        'tenant_payment_id' => $existingPayment->id,
                        'tenant_id' => $tenant_id,
                        'property_id' => $property->id,
                        'amount_paid' => $feeDifference,
                        'payment_date' => $tenantRegistration->paid_date,
                        'payment_mode' => $request->input('payment_mode', 'cash'),
                        'utr_or_reference_number' => $request->input('utr_or_reference_number', null),
                        'received_by' => $request->input('received_by', 'system'),
                        'remarks' => $request->input('remarks', 'Registration fees correction'),
                    ]);
                }
            } else {
                // If no existing payment record found, create new one
                if ($feeDifference > 0) {
                    $tenantPayment = TenantPayment::create([
                        'tenant_id' => $tenant_id,
                        'amount_paid' => $feeDifference,
                        'payment_date' => $tenantRegistration->paid_date,
                        'status' => 'paid'
                    ]);

                    PaymentDetail::create([
                        'tenant_payment_id' => $tenantPayment->id,
                        'tenant_id' => $tenant_id,
                        'property_id' => $property->id,
                        'amount_paid' => $feeDifference,
                        'payment_date' => $tenantRegistration->paid_date,
                        'payment_mode' => $request->input('payment_mode', 'cash'),
                        'utr_or_reference_number' => $request->input('utr_or_reference_number', null),
                        'received_by' => $request->input('received_by', 'system'),
                        'remarks' => $request->input('remarks', 'Registration fees correction'),
                    ]);
                }
            }
        });

        return response()->json([
            'status' => 'success',
            'message' => 'Registration fees updated successfully',
            'data' => [
                'registration_fees' => $validated['registration_fees'],
                'tenant_id' => $tenant_id,
                'fee_difference' => $feeDifference,
                'payment_updated' => $existingPayment ? true : false,
                'payment_created' => !$existingPayment && $feeDifference > 0
            ]
        ], 200);
    }

    public function getRegistrationFees(Request $request)
    {
        $uuid = $request->route('uuid');
        $tenant_id = $request->route('tenant_id');

        $property = Property::where('uuid', $uuid)->firstOrFail();

        // Find the tenant registration record for this tenant and property
        $tenantRegistration = TenantRegistration::where('tenant_id', $tenant_id)
            ->whereHas('tenant', function ($query) use ($property) {
                $query->where('property_id', $property->id);
            })
            ->first();

        if (!$tenantRegistration) {
            return response()->json([
                'status' => 'error',
                'message' => 'Tenant registration record not found'
            ], 404);
        }

        return response()->json([
            'status' => 'success',
            'data' => [
                'registration_fees' => $tenantRegistration->registration_fees,
                'tenant_id' => $tenant_id,
                'paid_date' => $tenantRegistration->paid_date
            ]
        ], 200);
    }

    public function getAdvance(Request $request)
    {
        $uuid = $request->route('uuid');
        $tenant_id = $request->route('tenant_id');

        $property = Property::where('uuid', $uuid)->firstOrFail();

        // Find the latest tenant registration record for this tenant and property
        $tenantRegistration = TenantRegistration::where('tenant_id', $tenant_id)
            ->whereHas('tenant', function ($query) use ($property) {
                $query->where('property_id', $property->id);
            })
            ->orderBy('created_at', 'desc')
            ->first();

        if (!$tenantRegistration) {
            return response()->json([
                'status' => 'error',
                'message' => 'Tenant registration record not found'
            ], 404);
        }

        // Get tenant rental to calculate expected total
        $tenant = Tenant::find($tenant_id);
        $rental = $tenant->rentals;
        $expectedTotal = 0;
        if ($rental) {
            // Expected total = rent + security_deposit + registration_fees (maintenance excluded)
            // Frontend logic: totalRent = rent + security_deposit, Expected = totalRent + reg_fees
            $expectedTotal = ($rental->rent ?? 0) + ($rental->security_deposit ?? 0) +
                ($tenantRegistration->registration_fees ?? 0);
        } else {
            // If no rental, calculate based on paid amounts
            $expectedTotal = ($tenantRegistration->paid_rent ?? 0) + ($tenantRegistration->registration_fees ?? 0);
        }

        return response()->json([
            'status' => 'success',
            'data' => [
                'paid_advance' => $tenantRegistration->paid_advance ?? 0,
                'paid_rent' => $tenantRegistration->paid_rent ?? 0,
                'registration_fees' => $tenantRegistration->registration_fees ?? 0,
                'total_amount' => $tenantRegistration->total_amount ?? 0,
                'due' => $tenantRegistration->due ?? 0,
                'expected_total' => $expectedTotal,
                'tenant_id' => $tenant_id,
                'paid_date' => $tenantRegistration->paid_date
            ]
        ], 200);
    }

    public function updateAdvance(Request $request)
    {
        $uuid = $request->route('uuid');
        $tenant_id = $request->route('tenant_id');

        $validated = $request->validate([
            'paid_advance' => 'required|numeric|min:0',
            'payment_mode' => 'nullable|string',
            'utr_or_reference_number' => 'nullable|string',
            'received_by' => 'nullable|string',
            'remarks' => 'nullable|string'
        ]);

        $property = Property::where('uuid', $uuid)->firstOrFail();

        // Find the latest tenant registration record for this tenant and property
        $tenantRegistration = TenantRegistration::where('tenant_id', $tenant_id)
            ->whereHas('tenant', function ($query) use ($property) {
                $query->where('property_id', $property->id);
            })
            ->orderBy('created_at', 'desc')
            ->first();

        if (!$tenantRegistration) {
            return response()->json([
                'status' => 'error',
                'message' => 'Tenant registration record not found'
            ], 404);
        }

        $oldAdvance = $tenantRegistration->paid_advance ?? 0;
        $newAdvance = $validated['paid_advance'];
        $advanceDifference = $newAdvance - $oldAdvance;

        // Get tenant rental to recalculate due
        $tenant = Tenant::find($tenant_id);
        $rental = $tenant->rentals;

        // Calculate expected total based on frontend registration logic
        // Frontend: totalRent = rent + security_deposit
        // Expected = totalRent + registrationFees = rent + security_deposit + registration_fees
        // Note: Maintenance is NOT included in expected total for due calculation
        $expectedTotal = 0;
        if ($rental) {
            // Expected = rent + security_deposit + registration_fees (maintenance excluded)
            $expectedTotal = ($rental->rent ?? 0) + ($rental->security_deposit ?? 0) +
                ($tenantRegistration->registration_fees ?? 0);
        } else {
            // If no rental, use paid_rent as base (fallback)
            $expectedTotal = ($tenantRegistration->paid_rent ?? 0) + ($tenantRegistration->registration_fees ?? 0);
        }

        // Recalculate total_amount and due
        // Total amount = paid_rent + paid_advance + registration_fees
        $paidRent = $tenantRegistration->paid_rent ?? 0;
        $registrationFees = $tenantRegistration->registration_fees ?? 0;
        $newTotalAmount = $paidRent + $newAdvance + $registrationFees;

        // Due calculation based on frontend logic:
        // Frontend: due = max(0, (rent + security_deposit + reg_fees) - (paid_rent + paid_advance + paid_reg_fees))
        // Expected = rent + security_deposit + registration_fees
        // So due = max(0, expected_total - total_amount)
        $newDue = max(0, $expectedTotal - $newTotalAmount);

        // Find existing payment records for this tenant and property
        $existingPayment = TenantPayment::where('tenant_id', $tenant_id)
            ->where('payment_date', $tenantRegistration->paid_date)
            ->where('status', 'paid')
            ->first();

        DB::transaction(function () use ($validated, $tenantRegistration, $tenant_id, $property, $advanceDifference, $request, $existingPayment, $newTotalAmount, $newDue) {
            // Update advance, total_amount, and recalculate due
            $tenantRegistration->update([
                'paid_advance' => $validated['paid_advance'],
                'total_amount' => $newTotalAmount,
                'due' => $newDue
            ]);

            if ($existingPayment) {
                // Update existing payment record
                $existingPayment->update([
                    'amount_paid' => $existingPayment->amount_paid + $advanceDifference
                ]);

                // Update existing payment detail record
                $existingPaymentDetail = PaymentDetail::where('tenant_payment_id', $existingPayment->id)
                    ->where('tenant_id', $tenant_id)
                    ->where('property_id', $property->id)
                    ->first();

                if ($existingPaymentDetail) {
                    $existingPaymentDetail->update([
                        'amount_paid' => $existingPaymentDetail->amount_paid + $advanceDifference,
                        'payment_mode' => $request->input('payment_mode', $existingPaymentDetail->payment_mode),
                        'utr_or_reference_number' => $request->input('utr_or_reference_number', $existingPaymentDetail->utr_or_reference_number),
                        'received_by' => $request->input('received_by', $existingPaymentDetail->received_by),
                        'remarks' => $request->input('remarks', $existingPaymentDetail->remarks . ' (Advance payment correction)'),
                    ]);
                } else {
                    // Create new payment detail if none exists
                    PaymentDetail::create([
                        'tenant_payment_id' => $existingPayment->id,
                        'tenant_id' => $tenant_id,
                        'property_id' => $property->id,
                        'amount_paid' => $advanceDifference,
                        'payment_date' => $tenantRegistration->paid_date,
                        'payment_mode' => $request->input('payment_mode', 'cash'),
                        'utr_or_reference_number' => $request->input('utr_or_reference_number', null),
                        'received_by' => $request->input('received_by', 'system'),
                        'remarks' => $request->input('remarks', 'Advance payment correction'),
                    ]);
                }
            } else {
                // If no existing payment record found, create new one
                if ($advanceDifference != 0) {
                    $tenantPayment = TenantPayment::create([
                        'tenant_id' => $tenant_id,
                        'amount_paid' => abs($advanceDifference),
                        'payment_date' => $tenantRegistration->paid_date,
                        'status' => 'paid'
                    ]);

                    PaymentDetail::create([
                        'tenant_payment_id' => $tenantPayment->id,
                        'tenant_id' => $tenant_id,
                        'property_id' => $property->id,
                        'amount_paid' => abs($advanceDifference),
                        'payment_date' => $tenantRegistration->paid_date,
                        'payment_mode' => $request->input('payment_mode', 'cash'),
                        'utr_or_reference_number' => $request->input('utr_or_reference_number', null),
                        'received_by' => $request->input('received_by', 'system'),
                        'remarks' => $request->input('remarks', $advanceDifference > 0 ? 'Advance payment added' : 'Advance payment reduced'),
                    ]);
                }
            }
        });

        return response()->json([
            'status' => 'success',
            'message' => 'Advance payment updated successfully',
            'data' => [
                'paid_advance' => $validated['paid_advance'],
                'total_amount' => $newTotalAmount,
                'due' => $newDue,
                'tenant_id' => $tenant_id,
                'advance_difference' => $advanceDifference,
                'payment_updated' => $existingPayment ? true : false,
                'payment_created' => !$existingPayment && $advanceDifference != 0
            ]
        ], 200);
    }

    /**
     * Safe update for tenant details - only updates personal information
     * Does not affect property_id, uuid, or any relationships
     */
    public function safeUpdate(Request $request)
    {
        try {
            $uuid = $request->route('uuid');
            $tenant_id = $request->route('tenant_id');

            $property = Property::where('uuid', $uuid)->firstOrFail();
            $tenant = Tenant::where('id', $tenant_id)
                ->where('property_id', $property->id)
                ->firstOrFail();

            // For PUT requests with multipart/form-data, Laravel doesn't parse the body automatically
            // We need to manually parse it or use a workaround
            $requestData = [];

            // Try to get data from request - for PUT with FormData, we need to check multiple sources
            $formFields = [
                'name',
                'mobile',
                'email',
                'gender',
                'occupation',
                'address',
                'blood_group',
                'emergency_contact',
                'parent_contact_number',
                'student_or_working',
                'work_place',
                'dob',
                'status'
            ];

            // Method 1: Try request->input() (works for POST, not always for PUT)
            foreach ($formFields as $field) {
                $value = $request->input($field);
                if ($value !== null && $value !== '') {
                    $requestData[$field] = $value;
                }
            }

            // Method 2: If input() didn't work, try parsing from request->all() excluding property
            if (empty($requestData)) {
                $allData = $request->all();
                unset($allData['property']); // Remove middleware-added property

                foreach ($formFields as $field) {
                    if (isset($allData[$field]) && $allData[$field] !== '') {
                        $requestData[$field] = $allData[$field];
                    }
                }
            }

            // Method 3: If still empty, manually parse multipart/form-data for PUT requests
            // Laravel doesn't automatically parse PUT request bodies with multipart/form-data
            if (empty($requestData) && $request->isMethod('PUT')) {
                $contentType = $request->header('Content-Type');
                if (strpos($contentType, 'multipart/form-data') !== false) {
                    // Get raw content
                    $rawContent = $request->getContent();

                    // Extract boundary
                    if (preg_match('/boundary=([^;]+)/', $contentType, $matches)) {
                        $boundary = trim($matches[1]);
                        $parts = explode('--' . $boundary, $rawContent);

                        foreach ($parts as $part) {
                            // Skip empty parts and closing boundary
                            if (empty(trim($part)) || trim($part) === '--') {
                                continue;
                            }

                            // Extract field name
                            if (preg_match('/name="([^"]+)"/', $part, $nameMatch)) {
                                $fieldName = $nameMatch[1];

                                // Skip if not in our form fields list
                                if (!in_array($fieldName, $formFields)) {
                                    continue;
                                }

                                // Extract value (content after headers, before next boundary)
                                // Headers end with \r\n\r\n
                                $valueStart = strpos($part, "\r\n\r\n");
                                if ($valueStart !== false) {
                                    $value = substr($part, $valueStart + 4);
                                    // Remove trailing boundary and whitespace
                                    $value = preg_replace('/\r\n--.*$/s', '', $value);
                                    $value = trim($value);

                                    if ($value !== '') {
                                        $requestData[$fieldName] = $value;
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Log raw request data for debugging
            Log::info('Raw request data received', [
                'tenant_id' => $tenant->id,
                'form_fields' => $requestData,
                'all_data_keys' => array_keys($request->all()),
                'input_method' => 'input()',
                'content_type' => $request->header('Content-Type'),
                'has_files' => $request->hasFile('photo') || $request->hasFile('aadhar'),
                'request_method' => $request->method(),
                'request_content_length' => strlen($request->getContent())
            ]);

            // Clean mobile number before validation if provided
            if (isset($requestData['mobile']) && !empty($requestData['mobile'])) {
                $cleanedMobile = preg_replace('/\D/', '', $requestData['mobile']);
                $request->merge(['mobile' => $cleanedMobile]);
                $requestData['mobile'] = $cleanedMobile;
            }

            // Validate
            $validated = $request->validate([
                'name' => 'sometimes|string|max:255',
                'mobile' => 'sometimes|string|max:15|unique:tenants,mobile,' . $tenant->id,
                'email' => 'sometimes|nullable|email|max:255|unique:tenants,email,' . $tenant->id,
                'gender' => 'sometimes|in:Male,Female,Other',
                'occupation' => 'sometimes|string|max:255',
                'address' => 'sometimes|nullable|string|max:500',
                'blood_group' => 'sometimes|nullable|string|max:5',
                'emergency_contact' => 'sometimes|nullable|string|max:15',
                'parent_contact_number' => 'sometimes|nullable|string|max:15',
                'student_or_working' => 'sometimes|nullable|string|max:50',
                'work_place' => 'sometimes|nullable|string|max:255',
                'dob' => 'sometimes|nullable|date',
                'photo' => 'sometimes|nullable|image|mimes:jpg,jpeg,png|max:2048',
                'aadhar' => 'sometimes|nullable|image|mimes:jpg,jpeg,png,pdf|max:2048',
                'status' => 'sometimes|nullable|string',
            ]);

            // Only allow updating safe fields (not id, uuid, property_id, or timestamps)
            $safeFields = [
                'name',
                'mobile',
                'email',
                'gender',
                'occupation',
                'address',
                'blood_group',
                'emergency_contact',
                'parent_contact_number',
                'student_or_working',
                'work_place',
                'dob',
                'status'
            ];

            // Build update data - prioritize validated, fallback to request data
            $updateData = [];
            foreach ($safeFields as $field) {
                // First check validated data
                if (isset($validated[$field])) {
                    $updateData[$field] = $validated[$field];
                }
                // Then check raw request data (for FormData fields that might not pass validation)
                elseif (isset($requestData[$field])) {
                    $value = $requestData[$field];
                    // Only add if it's not empty or if it's explicitly null/empty string (for clearing)
                    if ($value !== '' || $field === 'email' || $field === 'address') {
                        $updateData[$field] = $value === '' ? null : $value;
                    }
                }
            }

            // Log what we're trying to update
            Log::info('Update data prepared', [
                'tenant_id' => $tenant->id,
                'validated' => $validated,
                'request_data_fields' => array_intersect_key($requestData, array_flip($safeFields)),
                'update_data' => $updateData
            ]);

            // Handle file uploads
            if ($request->hasFile('photo')) {
                // Delete old photo if exists
                if ($tenant->photo) {
                    $oldPhotoPath = str_replace('https://api.srimahahostels.com/storage/', '', $tenant->photo);
                    Storage::disk('public')->delete($oldPhotoPath);
                }
                $updateData['photo'] = $request->file('photo')->store('tenants/photos', 'public');
            }

            if ($request->hasFile('aadhar')) {
                // Delete old aadhar if exists
                if ($tenant->aadhar) {
                    $oldAadharPath = str_replace('https://api.srimahahostels.com/storage/', '', $tenant->aadhar);
                    Storage::disk('public')->delete($oldAadharPath);
                }
                $updateData['aadhar'] = $request->file('aadhar')->store('tenants/aadhars', 'public');
            }

            // Log the update data for debugging
            Log::info('Tenant update data', [
                'tenant_id' => $tenant->id,
                'update_data' => $updateData,
                'request_data' => $request->all()
            ]);

            // Filter out values that haven't changed
            $filteredUpdateData = [];
            foreach ($updateData as $key => $value) {
                // Handle null values - only update if current value is not null or if new value is explicitly null
                if ($value === null && $tenant->$key === null) {
                    continue; // Skip if both are null
                }

                // Compare current value with new value
                $currentValue = $tenant->$key;
                if ($currentValue != $value) {
                    $filteredUpdateData[$key] = $value;
                }
            }

            // Check if there's anything to update after filtering
            if (empty($filteredUpdateData)) {
                Log::info('No changes detected for tenant', [
                    'tenant_id' => $tenant->id,
                    'original_update_data' => $updateData
                ]);
                return response()->json([
                    'status' => 'success',
                    'message' => 'No changes detected',
                    'data' => $tenant
                ], 200);
            }

            // Use filtered data for update
            $updateData = $filteredUpdateData;

            // Update tenant using DB query builder as fallback if model update fails
            $updated = false;
            try {
                // First try using Eloquent update
                $updated = $tenant->update($updateData);

                if (!$updated) {
                    // Fallback to DB query builder
                    Log::warning('Eloquent update returned false, trying DB update', [
                        'tenant_id' => $tenant->id
                    ]);
                    $affectedRows = DB::table('tenants')
                        ->where('id', $tenant->id)
                        ->update($updateData);
                    $updated = $affectedRows > 0;
                }
            } catch (\Exception $e) {
                Log::error('Exception during tenant update', [
                    'tenant_id' => $tenant->id,
                    'error' => $e->getMessage(),
                    'update_data' => $updateData
                ]);

                // Try DB update as fallback
                try {
                    $affectedRows = DB::table('tenants')
                        ->where('id', $tenant->id)
                        ->update($updateData);
                    $updated = $affectedRows > 0;
                } catch (\Exception $dbException) {
                    Log::error('DB update also failed', [
                        'tenant_id' => $tenant->id,
                        'error' => $dbException->getMessage()
                    ]);
                }
            }

            if (!$updated) {
                Log::error('Failed to update tenant', [
                    'tenant_id' => $tenant->id,
                    'update_data' => $updateData
                ]);
                return response()->json([
                    'status' => 'error',
                    'message' => 'Failed to update tenant details'
                ], 500);
            }

            // Log successful update
            Log::info('Tenant updated successfully', [
                'tenant_id' => $tenant->id,
                'updated_fields' => array_keys($updateData)
            ]);

            // Update corresponding user record if it exists
            $user = User::where('tenant_id', $tenant->id)->first();
            if ($user) {
                $userUpdateData = [];

                // Sync name if changed
                if (isset($updateData['name'])) {
                    $userUpdateData['name'] = $updateData['name'];
                }

                // Sync mobile if changed - check for uniqueness in users table
                if (isset($updateData['mobile'])) {
                    $cleanMobile = preg_replace('/\D/', '', $updateData['mobile']);
                    // Check if mobile is unique in users table (excluding current user)
                    $existingUser = User::where('mobile', $cleanMobile)
                        ->where('id', '!=', $user->id)
                        ->first();

                    if ($existingUser) {
                        return response()->json([
                            'status' => 'error',
                            'message' => 'Mobile number already exists for another user'
                        ], 422);
                    }

                    $userUpdateData['mobile'] = $cleanMobile;
                }

                // Sync email if changed - check for uniqueness in users table
                if (isset($updateData['email'])) {
                    // Check if email is unique in users table (excluding current user)
                    $existingUser = User::where('email', $updateData['email'])
                        ->where('id', '!=', $user->id)
                        ->whereNotNull('email')
                        ->first();

                    if ($existingUser) {
                        return response()->json([
                            'status' => 'error',
                            'message' => 'Email already exists for another user'
                        ], 422);
                    }

                    $userUpdateData['email'] = $updateData['email'];
                }

                if (!empty($userUpdateData)) {
                    $userUpdated = $user->update($userUpdateData);
                    if (!$userUpdated) {
                        Log::warning("Failed to update user record for tenant {$tenant->id}");
                    }
                }
            } else {
                // If user doesn't exist, create one
                $cleanMobile = preg_replace('/\D/', '', $tenant->mobile ?? '');

                // Check if mobile already exists in users table
                $existingUser = User::where('mobile', $cleanMobile)->first();
                if ($existingUser) {
                    // Update existing user with tenant_id instead of creating new one
                    $existingUser->update([
                        'tenant_id' => $tenant->id,
                        'name' => $tenant->name,
                        'email' => $tenant->email ?? null,
                    ]);
                } else {
                    User::create([
                        'name' => $tenant->name,
                        'mobile' => $cleanMobile,
                        'email' => $tenant->email ?? null,
                        'password' => bcrypt($cleanMobile),
                        'role' => 'tenant',
                        'tenant_id' => $tenant->id
                    ]);
                }
            }

            // Refresh tenant model to get updated values
            $tenant->refresh();

            // Also reload from database to ensure we have the latest data
            $updatedTenant = Tenant::find($tenant->id);

            // Verify the update actually happened by checking one of the updated fields
            $verificationFailed = false;
            foreach ($updateData as $key => $expectedValue) {
                if ($key === 'photo' || $key === 'aadhar') {
                    continue; // Skip file fields as they have accessors
                }
                $actualValue = $updatedTenant->$key;
                if ($actualValue != $expectedValue) {
                    Log::warning('Update verification failed', [
                        'tenant_id' => $tenant->id,
                        'field' => $key,
                        'expected' => $expectedValue,
                        'actual' => $actualValue
                    ]);
                    $verificationFailed = true;
                }
            }

            if ($verificationFailed) {
                Log::error('Tenant update verification failed', [
                    'tenant_id' => $tenant->id,
                    'update_data' => $updateData
                ]);
            }

            Log::info('Tenant update completed', [
                'tenant_id' => $tenant->id,
                'updated_fields' => array_keys($updateData),
                'verification_passed' => !$verificationFailed
            ]);

            return response()->json([
                'status' => 'success',
                'message' => 'Tenant details updated successfully',
                'data' => $updatedTenant
            ], 200);
        } catch (\Illuminate\Validation\ValidationException $e) {
            return response()->json([
                'status' => 'error',
                'message' => 'Validation failed',
                'errors' => $e->errors()
            ], 422);
        } catch (\Exception $e) {
            Log::error("Error updating tenant: " . $e->getMessage(), [
                'tenant_id' => $tenant_id ?? null,
                'uuid' => $uuid ?? null,
                'trace' => $e->getTraceAsString()
            ]);

            return response()->json([
                'status' => 'error',
                'message' => 'Failed to update tenant details: ' . $e->getMessage()
            ], 500);
        }
    }
}
