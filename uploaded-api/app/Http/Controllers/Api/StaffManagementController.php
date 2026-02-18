<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Staff;
use App\Models\User;
use App\Models\Property;
use App\Models\Access;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

class StaffManagementController extends Controller
{
    /**
     * Get all staff for the authenticated admin
     */
    public function index(): JsonResponse
    {
        try {
            $adminId = auth()->id();
            $staff = Staff::where('admin_id', $adminId)
                ->with(['user', 'user.properties'])
                ->get();

            return response()->json([
                'success' => true,
                'message' => 'Staff retrieved successfully',
                'data' => [
                    'staff' => $staff
                ]
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to retrieve staff',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Create a new staff member
     */
    public function store(Request $request): JsonResponse
    {
        try {
            $validator = Validator::make($request->all(), [
                'name' => 'required|string|max:255',
                'email' => 'required|string|email|max:255|unique:users,email',
                'mobile' => 'required|string|max:15',
                'staff_type' => 'required|string|max:255',
                'role' => 'required|string|in:Admin,Property Manager,Telecalling,Maintenance',
                'property_ids' => 'array',
                'property_ids.*' => 'exists:properties,id'
            ]);

            if ($validator->fails()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Validation failed',
                    'errors' => $validator->errors()
                ], 422);
            }

            $adminId = auth()->id();

            // Create user account
            $user = User::create([
                'name' => $request->name,
                'email' => $request->email,
                'mobile' => $request->mobile,
                'password' => Hash::make('password123'), // Default password
                'role' => $request->role
            ]);

            // Create staff record
            $staff = Staff::create([
                'name' => $request->name,
                'email' => $request->email,
                'mobile' => $request->mobile,
                'staff_type' => $request->staff_type,
                'status' => 'active',
                'admin_id' => $adminId
            ]);

            // Update user with staff_id
            $user->update(['staff_id' => $staff->id]);

            // Assign property access if provided
            if ($request->has('property_ids') && is_array($request->property_ids)) {
                foreach ($request->property_ids as $propertyId) {
                    Access::create([
                        'user_id' => $user->id,
                        'property_id' => $propertyId
                    ]);
                }
            }

            return response()->json([
                'success' => true,
                'message' => 'Staff created successfully',
                'data' => [
                    'staff' => $staff->fresh(['user', 'user.properties'])
                ]
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to create staff',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Get staff details
     */
    public function show($id): JsonResponse
    {
        try {
            $adminId = auth()->id();
            $staff = Staff::where('id', $id)
                ->where('admin_id', $adminId)
                ->with(['user', 'user.properties'])
                ->firstOrFail();

            return response()->json([
                'success' => true,
                'message' => 'Staff retrieved successfully',
                'data' => [
                    'staff' => $staff
                ]
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to retrieve staff',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Update staff member
     */
    public function update(Request $request, $id): JsonResponse
    {
        try {
            $validator = Validator::make($request->all(), [
                'name' => 'sometimes|string|max:255',
                'email' => 'sometimes|string|email|max:255',
                'mobile' => 'sometimes|string|max:15',
                'staff_type' => 'sometimes|string|max:255',
                'status' => 'sometimes|string|in:active,inactive',
                'role' => 'sometimes|string|in:Admin,Property Manager,Telecalling,Maintenance',
                'property_ids' => 'sometimes|array',
                'property_ids.*' => 'exists:properties,id'
            ]);

            if ($validator->fails()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Validation failed',
                    'errors' => $validator->errors()
                ], 422);
            }

            $adminId = auth()->id();
            $staff = Staff::where('id', $id)
                ->where('admin_id', $adminId)
                ->firstOrFail();

            // Update staff record
            $staff->update($request->only(['name', 'email', 'mobile', 'staff_type', 'status']));

            // Update user record
            if ($staff->user) {
                $staff->user->update($request->only(['name', 'email', 'mobile', 'role']));
            }

            // Update property access if provided
            if ($request->has('property_ids')) {
                // Remove existing access
                Access::where('user_id', $staff->user->id)->delete();
                
                // Add new access
                if (is_array($request->property_ids)) {
                    foreach ($request->property_ids as $propertyId) {
                        Access::create([
                            'user_id' => $staff->user->id,
                            'property_id' => $propertyId
                        ]);
                    }
                }
            }

            return response()->json([
                'success' => true,
                'message' => 'Staff updated successfully',
                'data' => [
                    'staff' => $staff->fresh(['user', 'user.properties'])
                ]
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to update staff',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Delete staff member
     */
    public function destroy($id): JsonResponse
    {
        try {
            $adminId = auth()->id();
            $staff = Staff::where('id', $id)
                ->where('admin_id', $adminId)
                ->firstOrFail();

            // Delete user account and related access
            if ($staff->user) {
                Access::where('user_id', $staff->user->id)->delete();
                $staff->user->delete();
            }

            $staff->delete();

            return response()->json([
                'success' => true,
                'message' => 'Staff deleted successfully'
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to delete staff',
                'error' => $e->getMessage()
            ], 500);
        }
    }

}
