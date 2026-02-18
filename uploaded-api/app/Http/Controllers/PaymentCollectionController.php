<?php

namespace App\Http\Controllers;

use App\Models\DuePayment;
use App\Models\Property;
use App\Models\TenantPayment;
use App\Models\PaymentDetail;
use App\Models\Access;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Carbon\Carbon;

class PaymentCollectionController extends Controller
{
    /**
     * Get due payments for the current month for properties the user has access to
     */
    public function getDuePaymentsThisMonth()
    {
        $user = Auth::user();

        // Get properties the user has access to through the accesses table
        $accessibleProperties = Access::where('user_id', $user->id)
            ->pluck('property_id');

        // Get due payments for current month for tenants in accessible properties
        $duePayments = DuePayment::whereHas('tenant', function ($query) use ($accessibleProperties) {
            $query->whereIn('property_id', $accessibleProperties);
        })
            ->whereMonth('due_date', Carbon::now()->month)
            ->whereYear('due_date', Carbon::now()->year)
            ->with([
                'tenant' => function ($query) {
                    $query->select('id', 'name', 'property_id')
                        ->with([
                            'property' => function ($query) {
                                $query->select('id', 'name', 'uuid');
                            },
                            'beds.room',
                            'beds.bed'
                        ]);
                },
                'tenantPayment'
            ])
            ->get();

        // Add electricity data using logic from DuePaymentController
        $previousMonth = Carbon::now()->subMonth();
        $previousMonthStart = $previousMonth->copy()->startOfMonth();
        $previousMonthEnd = $previousMonth->copy()->endOfMonth();

        $duePayments->each(function ($duePayment) use ($previousMonthStart, $previousMonthEnd) {
            $tenantId = $duePayment->tenant_id;

            // Get total electricity amount for this tenant for last month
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

            $duePayment->electricity_amount = $electricityData ? $electricityData->total_amount : 0;
            $duePayment->electricity_units = $electricityData ? round($electricityData->total_units, 2) : 0;
        });

        return response()->json([
            'status' => 'success',
            'data' => $duePayments
        ], 200);
    }

    /**
     * Get tenant payments for the current month for properties the user has access to
     */
    /**
     * Get tenant payments for the current month for properties the user has access to
     */
    public function getTenantPaymentsThisMonth()
    {
        $user = Auth::user();

        // Get properties the user has access to through the accesses table
        $accessibleProperties = Access::where('user_id', $user->id)
            ->pluck('property_id');

        // Get tenant payments for current month for tenants in accessible properties
        $allPayments = TenantPayment::whereHas('tenant', function ($query) use ($accessibleProperties) {
            $query->whereIn('property_id', $accessibleProperties);
        })
            ->whereMonth('payment_date', Carbon::now()->month)
            ->whereYear('payment_date', Carbon::now()->year)
            ->with([
                'tenant' => function ($query) {
                    $query->select('id', 'name', 'property_id')
                        ->with([
                            'property' => function ($query) {
                                $query->select('id', 'name', 'uuid');
                            },
                            'beds.room',
                            'beds.bed'
                        ]);
                },
                'paymentDetails',
                'duePayment'
            ])
            ->orderBy('id', 'desc')
            ->get();

        // Separate and filter
        // 1. Linked (Main List): Must have due_payment_id. Unique by due_payment_id (take latest).
        $linkedPayments = $allPayments->whereNotNull('due_payment_id')
            ->unique('due_payment_id')
            ->values();

        // 2. New Joining: No due_payment_id
        $newJoiningPayments = $allPayments->whereNotNull('token')
            ->values();

        // Helper to attach electricity data
        $previousMonth = Carbon::now()->subMonth();
        $previousMonthStart = $previousMonth->copy()->startOfMonth();
        $previousMonthEnd = $previousMonth->copy()->endOfMonth();

        $attachElectricity = function ($payments) use ($previousMonthStart, $previousMonthEnd) {
            foreach ($payments as $payment) {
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

                $payment->electricity_amount = $electricityData ? $electricityData->total_amount : 0;
                $payment->electricity_units = $electricityData ? round($electricityData->total_units, 2) : 0;
            }
            return $payments;
        };

        // Attach electricity to both lists
        $linkedPayments = $attachElectricity($linkedPayments);
        $newJoiningPayments = $attachElectricity($newJoiningPayments);

        return response()->json([
            'status' => 'success',
            'data' => $linkedPayments,
            'new_joining' => $newJoiningPayments
        ], 200);
    }

    /**
     * Get due payments for a specific property
     */
    public function getDuePaymentsByProperty($propertyUuid)
    {
        $user = Auth::user();

        // Get the property
        $property = Property::where('uuid', $propertyUuid)->first();

        if (!$property) {
            return response()->json([
                'status' => 'error',
                'message' => 'Property not found'
            ], 404);
        }

        // Check if user has access to this property through the accesses table
        if (
            !Access::where('user_id', $user->id)
                ->where('property_id', $property->id)
                ->exists()
        ) {
            return response()->json([
                'status' => 'error',
                'message' => 'Unauthorized access to this property'
            ], 403);
        }

        $duePayments = DuePayment::whereHas('tenant', function ($query) use ($property) {
            $query->where('property_id', $property->id)->where('status', 'unpaid')->where('due_date', '>=', Carbon::now()->startOfMonth()->toDateString());
        })
            ->with([
                'tenant' => function ($query) {
                    $query->select('id', 'name', 'property_id')
                        ->with([
                            'property' => function ($query) {
                                $query->select('id', 'name', 'uuid');
                            },
                            'beds.room'
                        ]);
                },
                'tenantPayment'
            ])
            ->get();

        // Add electricity data using logic from DuePaymentController
        $previousMonth = Carbon::now()->subMonth();
        $previousMonthStart = $previousMonth->copy()->startOfMonth();
        $previousMonthEnd = $previousMonth->copy()->endOfMonth();

        $duePayments->each(function ($duePayment) use ($previousMonthStart, $previousMonthEnd) {
            $tenantId = $duePayment->tenant_id;

            // Get total electricity amount for this tenant for last month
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

            $duePayment->electricity_amount = $electricityData ? $electricityData->total_amount : 0;
            $duePayment->electricity_units = $electricityData ? round($electricityData->total_units, 2) : 0;
        });

        return response()->json([
            'status' => 'success',
            'data' => $duePayments
        ], 200);
    }

    /**
     * Get tenant payments for a specific property
     */
    public function getTenantPaymentsByProperty($propertyUuid)
    {
        $user = Auth::user();

        // Get the property
        $property = Property::where('uuid', $propertyUuid)->first();

        if (!$property) {
            return response()->json([
                'status' => 'error',
                'message' => 'Property not found'
            ], 404);
        }

        // Check if user has access to this property through the accesses table
        if (
            !Access::where('user_id', $user->id)
                ->where('property_id', $property->id)
                ->exists()
        ) {
            return response()->json([
                'status' => 'error',
                'message' => 'Unauthorized access to this property'
            ], 403);
        }

        $allPayments = TenantPayment::whereHas('tenant', function ($query) use ($property) {
            $query->where('property_id', $property->id);
        })
            ->whereMonth('payment_date', Carbon::now()->month)
            ->whereYear('payment_date', Carbon::now()->year)
            ->with([
                'tenant' => function ($query) {
                    $query->select('id', 'name', 'property_id')
                        ->with([
                            'property' => function ($query) {
                                $query->select('id', 'name', 'uuid');
                            },
                            'beds.room'
                        ]);
                },
                'paymentDetails',
                'duePayment'
            ])
            ->orderBy('id', 'desc')
            ->get();

        // Separate and filter
        // 1. Linked (Main List): Must have due_payment_id. Unique by due_payment_id (take latest).
        $linkedPayments = $allPayments->whereNotNull('due_payment_id')
            ->unique('due_payment_id')
            ->values();

        // 2. New Joining: No due_payment_id
        $newJoiningPayments = $allPayments->whereNotNull('token')
            ->values();

        // Helper to attach electricity data
        $previousMonth = Carbon::now()->subMonth();
        $previousMonthStart = $previousMonth->copy()->startOfMonth();
        $previousMonthEnd = $previousMonth->copy()->endOfMonth();

        $attachElectricity = function ($payments) use ($previousMonthStart, $previousMonthEnd) {
            foreach ($payments as $payment) {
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

                $payment->electricity_amount = $electricityData ? $electricityData->total_amount : 0;
                $payment->electricity_units = $electricityData ? round($electricityData->total_units, 2) : 0;
            }
            return $payments;
        };

        // Attach electricity to both lists
        $linkedPayments = $attachElectricity($linkedPayments);
        $newJoiningPayments = $attachElectricity($newJoiningPayments);

        return response()->json([
            'status' => 'success',
            'data' => $linkedPayments,
            'new_joining' => $newJoiningPayments
        ], 200);
    }

    public function recordPayment(Request $request)
    {
        $validated = $request->validate([
            'tenant_id' => 'required|exists:tenants,id',
            'due_payment_id' => 'required|exists:due_payments,id',
            'amount_paid' => 'required|numeric|min:0',
            'payment_date' => 'required|date',
            'payment_mode' => 'nullable|string|max:255',
            'utr_or_reference_number' => 'nullable|string|max:255',
            'received_by' => 'nullable|string|max:255',
            'remarks' => 'nullable|string|max:500',
        ]);

        // Create TenantPayment
        $tenantPayment = \App\Models\TenantPayment::create([
            'tenant_id' => $validated['tenant_id'],
            'amount_paid' => $validated['amount_paid'],
            'due_payment_id' => $validated['due_payment_id'],
            'payment_date' => $validated['payment_date'],
            'status' => 'pending'
        ]);

        // Create PaymentDetail
        $propertyId = $request->input('property_id');
        if (!$propertyId) {
            $propertyId = \App\Models\DuePayment::find($validated['due_payment_id'])->property_id ?? null;
        }
        \App\Models\PaymentDetail::create([
            'tenant_payment_id' => $tenantPayment->id,
            'tenant_id' => $validated['tenant_id'],
            'property_id' => $propertyId,
            'amount_paid' => $validated['amount_paid'],
            'payment_date' => $validated['payment_date'],
            'payment_mode' => $validated['payment_mode'] ?? 'unknown',
            'utr_or_reference_number' => $validated['utr_or_reference_number'],
            'received_by' => $validated['received_by'] ?? $request->user()->name,
            'remarks' => $validated['remarks'],
        ]);

        // Update due payment status
        $duePayment = \App\Models\DuePayment::find($validated['due_payment_id']);
        if ($duePayment) {
            $duePayment->status = 'verifying';
            $duePayment->save();
        }

        return response()->json(['message' => 'Payment recorded successfully!'], 201);
    }
}
