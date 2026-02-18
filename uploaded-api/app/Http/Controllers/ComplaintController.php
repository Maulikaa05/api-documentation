<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use App\Models\Complaint;

class ComplaintController extends Controller
{
    /**
     * Display a listing of the complaints for authenticated tenant.
     */
    public function index(Request $request)
    {
        try {
            $complaints = Complaint::where('tenant_id', $request->user()->tenant_id)
                ->with(['property', 'tenant'])
                ->get();

            return response()->json([
                'status' => 'success',
                'data' => $complaints->map(function ($complaint) {
                    return [
                        'id' => $complaint->id,
                        'complaint' => $complaint->complaint,
                        'tenant_id' => $complaint->tenant_id,
                        'property_id' => $complaint->property_id,
                        'complaint_category' => $complaint->complaint_category,
                        'remarks' => $complaint->remarks,
                        'date' => $complaint->date,
                        'status' => $complaint->status, // Include status in the response
                        'property' => $complaint->property,
                        'tenant' => $complaint->tenant
                    ];
                })
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'status' => 'error',
                'message' => 'Failed to retrieve complaints'
            ], 500);
        }
    }

    /**
     * Display a listing of all complaints (admin/superuser).
     */
    public function allComplaints()
    {
        try {
            $complaints = Complaint::with(['property', 'tenant'])->get();

            return response()->json([
                'status' => 'success',
                'data' => $complaints->map(function ($complaint) {
                    return [
                        'id' => $complaint->id,
                        'complaint' => $complaint->complaint,
                        'tenant_id' => $complaint->tenant_id,
                        'property_id' => $complaint->property_id,
                        'complaint_category' => $complaint->complaint_category,
                        'remarks' => $complaint->remarks,
                        'date' => $complaint->date,
                        'status' => $complaint->status,
                        'property' => $complaint->property,
                        'tenant' => $complaint->tenant
                    ];
                })
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'status' => 'error',
                'message' => 'Failed to retrieve all complaints'
            ], 500);
        }
    }

    /**
     * Store a newly created complaint in storage.
     */
    public function store(Request $request)
    {
        try {
            $validated = $request->validate([
                'complaint' => 'required|string',
                'complaint_category' => 'required|string',
                'remarks' => 'nullable|string',
                'date' => 'required|date'
            ]);

            $tenant = $request->user()->tenant;
            $property_id = $tenant->property_id;

            $complaint = Complaint::create([
                ...$validated,
                'tenant_id' => $request->user()->tenant_id,
                'property_id' => $property_id,
                'status' => $request->input('status', 'pending') // Default status to 'pending' if not provided
            ]);

            return response()->json([
                'status' => 'success',
                'data' => $complaint
            ], 201);
        } catch (\Illuminate\Validation\ValidationException $e) {
            return response()->json([
                'status' => 'error',
                'errors' => $e->errors()
            ], 422);
        } catch (\Exception $e) {
            return response()->json([
                'status' => 'error',
                'message' => 'Failed to create complaint'
            ], 500);
        }
    }

    /**
     * Display the specified complaint.
     */
    public function show(Request $request, $id)
    {
        try {
            $complaint = Complaint::with(['property', 'tenant'])
                ->findOrFail($id);

            if ($complaint->tenant_id !== $request->user()->tenant_id) {
                return response()->json([
                    'status' => 'error',
                    'message' => 'Unauthorized access'
                ], 403);
            }

            return response()->json([
                'status' => 'success',
                'data' => [
                    'id' => $complaint->id,
                    'complaint' => $complaint->complaint,
                    'tenant_id' => $complaint->tenant_id,
                    'property_id' => $complaint->property_id,
                    'complaint_category' => $complaint->complaint_category,
                    'remarks' => $complaint->remarks,
                    'date' => $complaint->date,
                    'status' => $complaint->status, // Include status in the response
                    'property' => $complaint->property,
                    'tenant' => $complaint->tenant
                ]
            ]);
        } catch (\Illuminate\Database\Eloquent\ModelNotFoundException $e) {
            return response()->json([
                'status' => 'error',
                'message' => 'Complaint not found'
            ], 404);
        } catch (\Exception $e) {
            return response()->json([
                'status' => 'error',
                'message' => 'Failed to retrieve complaint'
            ], 500);
        }
    }

    /**
     * Update the specified complaint in storage.
     */
    public function update(Request $request, $id)
    {
        try {
            $complaint = Complaint::findOrFail($id);

            $validated = $request->validate([
                'complaint' => 'sometimes|string',
                'property_id' => 'sometimes|exists:properties,id',
                'complaint_category' => 'sometimes|string',
                'remarks' => 'nullable|string',
                'date' => 'sometimes|date',
                'status' => 'sometimes|string' // Add status validation
            ]);

            $complaint->update([
                ...$validated,
                'status' => $request->input('status', $complaint->status) // Update status if provided, otherwise keep current
            ]);

            return response()->json([
                'status' => 'success',
                'data' => $complaint
            ]);
        } catch (\Illuminate\Validation\ValidationException $e) {
            return response()->json([
                'status' => 'error',
                'errors' => $e->errors()
            ], 422);
        } catch (\Illuminate\Database\Eloquent\ModelNotFoundException $e) {
            return response()->json([
                'status' => 'error',
                'message' => 'Complaint not found'
            ], 404);
        } catch (\Exception $e) {
            return response()->json([
                'status' => 'error',
                'message' => 'Failed to update complaint'
            ], 500);
        }
    }

    /**
     * Remove the specified complaint from storage.
     */
    public function destroy(Request $request, $id)
    {
        try {
            $complaint = Complaint::findOrFail($id);

            if ($complaint->tenant_id !== $request->user()->tenant_id) {
                return response()->json([
                    'status' => 'error',
                    'message' => 'Unauthorized access'
                ], 403);
            }

            $complaint->delete();

            return response()->json([
                'status' => 'success',
                'message' => 'Complaint deleted successfully'
            ]);
        } catch (\Illuminate\Database\Eloquent\ModelNotFoundException $e) {
            return response()->json([
                'status' => 'error',
                'message' => 'Complaint not found'
            ], 404);
        } catch (\Exception $e) {
            return response()->json([
                'status' => 'error',
                'message' => 'Failed to delete complaint'
            ], 500);
        }
    }
}
