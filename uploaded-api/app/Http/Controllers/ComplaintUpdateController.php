<?php

namespace App\Http\Controllers;

use App\Models\ComplaintUpdate;
use Illuminate\Http\Request;

class ComplaintUpdateController extends Controller
{
    // List all updates for a complaint
    public function index($complaint_id)
    {
        $updates = ComplaintUpdate::where('complaint_id', $complaint_id)
            ->with('user:id,name,email')
            ->orderBy('created_at', 'desc')
            ->get();
        return response()->json($updates);
    }

    // Store a new update
    public function store(Request $request)
    {
        $validated = $request->validate([
            'complaint_id' => 'required|exists:complaints,id',
            'update_text' => 'required|string',
            'status' => 'nullable|string',
        ]);
        $update = ComplaintUpdate::create([
            ...$validated,
            'user_id' => $request->user()->id,
        ]);
        $update->load('user:id,name,email');
        return response()->json($update, 201);
    }

    // Show a single update
    public function show($id)
    {
        $update = ComplaintUpdate::with('user:id,name,email')->findOrFail($id);
        return response()->json($update);
    }

    // Update an update
    public function update(Request $request, $id)
    {
        $update = ComplaintUpdate::findOrFail($id);
        $validated = $request->validate([
            'update_text' => 'sometimes|string',
            'status' => 'nullable|string',
        ]);
        $update->update($validated);
        return response()->json($update);
    }

    // Delete an update
    public function destroy($id)
    {
        $update = ComplaintUpdate::findOrFail($id);
        $update->delete();
        return response()->json(['message' => 'Deleted'], 200);
    }
}
