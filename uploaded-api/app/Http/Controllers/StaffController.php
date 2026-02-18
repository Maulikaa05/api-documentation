<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use App\Models\Staff;
use App\Models\User;
use Illuminate\Support\Facades\Auth;

class StaffController extends Controller
{
    public function create()
    {
        return view('staff.create');
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'mobile' => 'required|string|max:15',
            'email' => 'required|string|email|max:255|unique:staff,email',
            'staff_type' => 'required|string|max:255',
            'status' => 'required|string|max:255',
        ]);

        // Get the authenticated user
        $adminId = Auth::id();

        // Create the staff entry
        $staff = Staff::create(array_merge($validated, ['admin_id' => $adminId]));

        // Create a user entry for the staff
        User::create([
            'name' => $validated['name'],
            'email' => $validated['email'],
            'password' => bcrypt('password'), // Default password, should be updated by staff
            'role' => 'staff_user',
        ]);

        return response()->json(['message' => 'Staff created successfully.', 'staff' => $staff]);
    }

    public function update(Request $request, $id)
    {
        $validated = $request->validate([
            'name' => 'sometimes|string|max:255',
            'mobile' => 'sometimes|string|max:15',
            'email' => 'sometimes|string|email|max:255|unique:staff,email,' . $id,
            'staff_type' => 'sometimes|string|max:255',
            'status' => 'sometimes|string|max:255',
        ]);

        $staff = Staff::findOrFail($id);
        $staff->update($validated);

        return response()->json(['message' => 'Staff updated successfully.', 'staff' => $staff]);
    }

    public function index()
    {
        $staff = Staff::all();
        return response()->json($staff);
    }

    public function show($id)
    {
        $staff = Staff::findOrFail($id);
        return response()->json($staff);
    }

    public function destroy($id)
    {
        $staff = Staff::findOrFail($id);
        $staff->delete();

        return response()->json(['message' => 'Staff deleted successfully.']);
    }
}
