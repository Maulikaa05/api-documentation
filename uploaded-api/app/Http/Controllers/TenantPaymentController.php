<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use App\Models\PaymentDetail;
use App\Models\Property;
use App\Models\TenantPayment;
use App\Models\TenantRegistration;
use Illuminate\Support\Facades\DB;

class TenantPaymentController extends Controller
{
    public function store(Request $request)
    {
        $validated = $request->validate([
            'amount_paid' => 'required|numeric|min:0',
            'payment_date' => 'required|date',
            'payment_mode' => 'nullable|string|max:255',
            'due_payment_id' => 'nullable|exists:due_payments,id',
            'utr_or_reference_number' => 'nullable|string|max:255',
            'received_by' => 'nullable|string|max:255',
            'remarks' => 'nullable|string|max:500',
        ]);

        // Check due payment status before proceeding
        if (!empty($validated['due_payment_id'])) {
            $duePayment = \App\Models\DuePayment::find($validated['due_payment_id']);
            if ($duePayment && $duePayment->status === 'verifying') {
                return response()->json([
                    'error' => 'Your previous payment is under verification. Please wait for approval or decline before making another payment.'
                ], 403);
            }
            if ($duePayment && !in_array($duePayment->status, ['unpaid', 'declined'])) {
                return response()->json([
                    'error' => 'Payment cannot be made for this due at the current status.'
                ], 403);
            }
        }

        $user = Auth::user();

        DB::transaction(function () use ($validated, $user) {
            // Create Tenant Payment
            $tenantPayment = TenantPayment::create([
                'tenant_id' => $user->tenant_id,
                'amount_paid' => $validated['amount_paid'],
                'due_payment_id' => $validated['due_payment_id'],
                'payment_date' => $validated['payment_date'],
            ]);

            // Create Payment Detail
            PaymentDetail::create([
                'tenant_payment_id' => $tenantPayment->id,
                'tenant_id' => $user->tenant_id,
                'property_id' => $user->tenant->property_id,
                'amount_paid' => $validated['amount_paid'],
                'payment_date' => $validated['payment_date'],
                'payment_mode' => $validated['payment_mode'] ?? 'unknown',
                'utr_or_reference_number' => $validated['utr_or_reference_number'],
                'received_by' => $validated['received_by'] ?? 'system',
                'remarks' => $validated['remarks'],
            ]);

            // Set due payment status to verifying
            if (!empty($validated['due_payment_id'])) {
                $duePayment = \App\Models\DuePayment::find($validated['due_payment_id']);
                if ($duePayment) {
                    $duePayment->status = 'verifying';
                    $duePayment->save();
                }
            }
        });

        return response()->json([
            'message' => 'Tenant payment and details recorded successfully!',
        ], 201);
    }

    public function showPaymentsByPropertyId(Request $request, $uuid)
    {
        $property = Property::where('uuid', $uuid)->first();

        if (!$property) {
            return response()->json(['error' => 'Property not found'], 404);
        }

        $propertyId = $property->id;

        $payments = TenantPayment::whereHas('paymentDetails', function ($query) use ($propertyId) {
            $query->where('property_id', $propertyId);
        })
            ->whereMonth('payment_date', now()->month)
            ->whereYear('payment_date', now()->year)
            ->with(['paymentDetails', 'tenant:id,name', 'duePayment'])
            ->orderBy('payment_date', 'desc')
            ->get();

        // Helper to attach electricity data to nested duePayment
        $previousMonth = \Carbon\Carbon::now()->subMonth();
        $previousMonthStart = $previousMonth->copy()->startOfMonth();
        $previousMonthEnd = $previousMonth->copy()->endOfMonth();

        $payments->each(function ($payment) use ($previousMonthStart, $previousMonthEnd) {
            if ($payment->duePayment) {
                $tenantId = $payment->tenant_id;
                $electricityData = \App\Models\TenantsElectricity::where('tenant_id', $tenantId)
                    ->selectRaw('SUM(bill) as total_amount, SUM(unit_consumed) as total_units')
                    ->where(function ($query) use ($previousMonthStart, $previousMonthEnd) {
                        $query->whereBetween('billing_date', [$previousMonthStart, $previousMonthEnd])
                            ->orWhere(function ($subQuery) use ($previousMonthStart, $previousMonthEnd) {
                                $subQuery->whereNull('billing_date')
                                    ->whereBetween('created_at', [$previousMonthStart, $previousMonthEnd]);
                            });
                    })
                    ->first();

                $payment->duePayment->electricity_amount = $electricityData ? $electricityData->total_amount : 0;
                $payment->duePayment->electricity_units = $electricityData ? round($electricityData->total_units, 2) : 0;
            }
        });

        return response()->json(['payments' => $payments], 200);
    }

    public function tenantpayment()
    {
        $tenantId = Auth::user()->tenant_id;

        if (!$tenantId) {
            return response()->json(['error' => 'Tenant ID not found'], 404);
        }

        $payments = TenantPayment::where('tenant_id', $tenantId)
            ->with('paymentDetails')
            ->get();

        return response()->json(['payments' => $payments], 200);
    }

    public function getPaymentsByTenantId($tenantId)
    {
        // Get regular tenant payments
        $payments = TenantPayment::where('tenant_id', $tenantId)
            ->with(['paymentDetails', 'tenant:id,name'])
            ->orderBy('payment_date', 'desc')
            ->orderBy('created_at', 'desc')
            ->get();

        // Get tenant registration payments
        $registrations = TenantRegistration::where('tenant_id', $tenantId)
            ->orderBy('paid_date', 'desc')
            ->orderBy('created_at', 'desc')
            ->get();

        // Format registration payments to match payment structure
        $registrationPayments = $registrations->map(function ($registration) {
            return [
                'id' => 'reg_' . $registration->id,
                'type' => 'registration',
                'amount_paid' => (string) $registration->total_amount,
                'payment_date' => $registration->paid_date,
                'status' => 'APPROVED', // Registration payments are considered approved
                'created_at' => $registration->created_at,
                'tenant' => $registration->tenant ? ['id' => $registration->tenant->id, 'name' => $registration->tenant->name] : null,
                'paymentDetails' => [
                    [
                        'id' => 'reg_detail_' . $registration->id,
                        'payment_mode' => 'Registration Payment',
                        'amount_paid' => (string) $registration->total_amount,
                        'utr_or_reference_number' => null,
                        'received_by' => 'System',
                        'remarks' => 'Registration Payment - Rent: ₹' . number_format($registration->paid_rent, 2) .
                            ', Advance: ₹' . number_format($registration->paid_advance, 2) .
                            ($registration->registration_fees > 0 ? ', Fees: ₹' . number_format($registration->registration_fees, 2) : '') .
                            ($registration->due > 0 ? ', Due: ₹' . number_format($registration->due, 2) : ''),
                        'payment_date' => $registration->paid_date,
                    ]
                ],
                'registration_details' => [
                    'paid_rent' => (string) $registration->paid_rent,
                    'paid_advance' => (string) $registration->paid_advance,
                    'registration_fees' => (string) $registration->registration_fees,
                    'due' => (string) $registration->due,
                    'total_amount' => (string) $registration->total_amount,
                ]
            ];
        });

        // Combine and sort all payments by date
        $allPayments = $payments->map(function ($payment) {
            return [
                'id' => $payment->id,
                'type' => 'regular',
                'amount_paid' => (string) $payment->amount_paid,
                'payment_date' => $payment->payment_date,
                'status' => $payment->status ?? 'PENDING',
                'created_at' => $payment->created_at,
                'tenant' => $payment->tenant ? ['id' => $payment->tenant->id, 'name' => $payment->tenant->name] : null,
                'paymentDetails' => $payment->paymentDetails->map(function ($detail) {
                    return [
                        'id' => $detail->id,
                        'payment_mode' => $detail->payment_mode,
                        'amount_paid' => (string) $detail->amount_paid,
                        'utr_or_reference_number' => $detail->utr_or_reference_number,
                        'received_by' => $detail->received_by,
                        'remarks' => $detail->remarks,
                        'payment_date' => $detail->payment_date,
                    ];
                })->toArray(),
            ];
        })->toArray();

        // Merge and sort by payment date (newest first)
        $combinedPayments = array_merge($allPayments, $registrationPayments->toArray());
        usort($combinedPayments, function ($a, $b) {
            $dateA = $a['payment_date'] ?? $a['created_at'];
            $dateB = $b['payment_date'] ?? $b['created_at'];
            return strtotime($dateB) - strtotime($dateA);
        });

        return response()->json([
            'status' => 'success',
            'data' => $combinedPayments
        ], 200);
    }

    public function updateStatus(Request $request, $id)
    {
        $validated = $request->validate([
            'status' => 'required|in:APPROVED,REJECTED,HOLD,paid',
        ]);

        $payment = TenantPayment::findOrFail($id);
        if ($validated['status'] === 'APPROVED' || $validated['status'] === 'paid' || $validated['status'] === 'Paid') {
            $payment->status = 'paid';
        } else {
            $payment->status = $validated['status'];
        }
        $payment->save();

        // Update related due payment status
        $duePayment = $payment->due_payment_id ? \App\Models\DuePayment::find($payment->due_payment_id) : null;
        if ($duePayment) {
            if ($validated['status'] === 'APPROVED' || $validated['status'] === 'paid' || $validated['status'] === 'Paid') {
                $duePayment->status = 'paid';
            } elseif ($validated['status'] === 'REJECTED') {
                $duePayment->status = 'declined';
            } elseif ($validated['status'] === 'HOLD') {
                $duePayment->status = 'hold';
            }
            $duePayment->save();
        }

        return response()->json([
            'message' => 'Payment status updated successfully.',
            'payment' => $payment,
            'due_payment' => $duePayment,
        ]);
    }
    public function verifyToken(Request $request)
    {
        $validated = $request->validate([
            'token' => 'required|string|exists:tenant_payments,token',
        ]);

        $payment = TenantPayment::with(['tenant', 'paymentDetails', 'tenant.beds.property', 'tenant.beds.bed', 'tenant.beds.room'])
            ->where('token', $validated['token'])
            ->where('status', 'pending')
            ->firstOrFail();

        $detail = $payment->paymentDetails->first();
        // Get the latest bed assignment for the tenant
        $tenantBed = \App\Models\TenantBed::where('tenant_id', $payment->tenant_id)
            ->with(['property', 'bed', 'room'])
            ->latest()
            ->first();

        return response()->json([
            'status' => 'success',
            'data' => [
                'token' => $payment->token,
                'amount' => $payment->amount_paid,
                'tenant_name' => $payment->tenant->name,
                'property_name' => $tenantBed ? optional($tenantBed->property)->name : 'N/A',
                'bed_name' => $tenantBed ? optional($tenantBed->bed)->name : 'N/A',
                'room_name' => $tenantBed ? optional($tenantBed->room)->name : 'N/A', // Using name as per Room model signature in previous outline
                'received_by' => $detail ? $detail->received_by : 'Unknown',
                'payment_date' => $payment->payment_date,
            ]
        ]);
    }

    public function confirmPayment(Request $request)
    {
        $validated = $request->validate([
            'token' => 'required|string|exists:tenant_payments,token',
            'received_by' => 'nullable|string|max:255'
        ]);

        $payment = TenantPayment::where('token', $validated['token'])
            ->where('status', 'pending')
            ->firstOrFail();

        DB::transaction(function () use ($payment, $validated) {
            // 1. Mark payment as paid
            $payment->update(['status' => 'paid']);

            // 1.5 Update Payment Detail Received By if provided
            if (!empty($validated['received_by'])) {
                $detail = PaymentDetail::where('tenant_payment_id', $payment->id)->first();
                if ($detail) {
                    $detail->update(['received_by' => $validated['received_by']]);
                }
            }

            // 2. Activate TenantBed
            // $tenantBed = \App\Models\TenantBed::where('tenant_id', $payment->tenant_id)
            //     ->where('status', 'Pending Approval')
            //     ->first();

            // if ($tenantBed) {
            //     // Determine correct status based on move-in date
            //     $moveInDate = \Carbon\Carbon::parse($tenantBed->move_in_date);
            //     $newStatus = $moveInDate->isToday() || $moveInDate->lessThan(\Carbon\Carbon::today()) ? 'Occupied' : 'Upcoming';

            //     $tenantBed->update(['status' => $newStatus]);
            // }
        });

        return response()->json([
            'status' => 'success',
            'message' => 'Payment confirmed and tenant activated successfully.'
        ]);
    }

    public function getPendingVerificationStats()
    {
        $user = Auth::user();

        // Determine accessible properties
        if ($user->role === 'admin' && $user->properties->isEmpty()) {
            $properties = Property::all();
        } else {
            $properties = $user->properties;
        }

        $stats = $properties->map(function ($property) {
            $count = TenantPayment::where('status', 'pending')
                ->whereNotNull('token')
                ->whereHas('paymentDetails', function ($q) use ($property) {
                    $q->where('property_id', $property->id);
                })
                ->count();

            return [
                'id' => $property->id,
                'uuid' => $property->uuid,
                'name' => $property->name,
                'count' => $count
            ];
        })->filter(function ($item) {
            return $item['count'] > 0;
        })->values();

        return response()->json([
            'status' => 'success',
            'data' => [
                'properties' => $stats,
                'total_pending' => $stats->sum('count')
            ]
        ]);
    }

    public function getPendingPayments(Request $request)
    {
        $user = Auth::user();
        $propertyUuid = $request->query('property_uuid');

        $query = TenantPayment::with(['tenant', 'paymentDetails', 'paymentDetails.property', 'tenant.beds.property', 'tenant.beds.bed', 'tenant.beds.room'])
            ->where('status', 'pending')
            ->whereNotNull('token'); // Enforce token existence

        // Access Control & Filtering
        if ($user->role === 'admin' && $user->properties->isEmpty()) {
            // Admin sees all, unless filtered
            if ($propertyUuid) {
                $property = Property::where('uuid', $propertyUuid)->first();
                if ($property) {
                    $query->whereHas('paymentDetails', function ($q) use ($property) {
                        $q->where('property_id', $property->id);
                    });
                }
            }
        } else {
            // Limited User
            $accessiblePropertyIds = $user->properties->pluck('id');

            if ($propertyUuid) {
                $property = Property::where('uuid', $propertyUuid)->whereIn('id', $accessiblePropertyIds)->first();
                if (!$property) {
                    return response()->json(['status' => 'error', 'message' => 'Unauthorized or Property not found'], 403);
                }
                $query->whereHas('paymentDetails', function ($q) use ($property) {
                    $q->where('property_id', $property->id);
                });
            } else {
                $query->whereHas('paymentDetails', function ($q) use ($accessiblePropertyIds) {
                    $q->whereIn('property_id', $accessiblePropertyIds);
                });
            }
        }

        $payments = $query->orderBy('created_at', 'desc')->get();

        $formatted = $payments->map(function ($payment) {
            $detail = $payment->paymentDetails->first();

            // Get property from payment details first (most accurate for the payment context)
            $property = $detail ? $detail->property : null;

            // Try to find the specific bed associated with this property
            $tenantBed = null;
            $bed = $payment->tenant->beds; // This is a single model (HasOne) or null

            if ($property && $bed) {
                if ($bed->property_id == $property->id) {
                    $tenantBed = $bed;
                }
            }

            // Fallback if property not found in details (shouldn't happen for valid payments) but try first bed
            if (!$tenantBed) {
                $tenantBed = $bed;
            }

            // If we still don't have a property name (e.g. no detail), try from bed
            $propertyName = $property ? $property->name : ($tenantBed ? optional($tenantBed->property)->name : 'N/A');

            return [
                'token' => $payment->token,
                'amount' => $payment->amount_paid,
                'payment_date' => $payment->payment_date,
                'created_at' => $payment->created_at,
                'tenant_name' => $payment->tenant->name,
                'property_name' => $propertyName,
                'bed_name' => $tenantBed ? optional($tenantBed->bed)->name : 'N/A',
                'room_name' => $tenantBed ? optional($tenantBed->room)->name : 'N/A',
                'received_by' => $detail ? $detail->received_by : 'Unknown',
            ];
        });

        return response()->json([
            'status' => 'success',
            'data' => $formatted
        ]);
    }
}
