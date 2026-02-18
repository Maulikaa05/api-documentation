<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use App\Models\MoveInRequest;

class MoveInRequestController extends Controller
{
    public function create()
    {
        return view('move_in_requests.create');
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'booker_name' => 'required|string|max:255',
            'contact_number' => 'required|string|max:15',
            'move_in_date' => 'required|date',
            'booked_date' => 'required|date',
            'bed_id' => 'required|string|exists:beds,id',
            'property_id' => 'required|integer|exists:properties,id',
            'booking_amount' => 'required|numeric|min:0',
            'move_in_expiry_date' => 'required|date|after:today',
        ]);

        MoveInRequest::create($validated);

        return response()->json(['message' => 'Move-in request created successfully.']);
    }

    public function update(Request $request, $id)
    {
        $validated = $request->validate([
            'booker_name' => 'sometimes|string|max:255',
            'contact_number' => 'sometimes|string|max:15',
            'move_in_date' => 'sometimes|date',
            'booked_date' => 'sometimes|date',
            'bed_id' => 'sometimes|integer|exists:beds,id',
            'property_id' => 'sometimes|integer|exists:properties,id',
            'booking_amount' => 'sometimes|numeric|min:0',
            'move_in_expiry_date' => 'sometimes|date|after:today',
        ]);

        $moveInRequest = MoveInRequest::findOrFail($id);
        $moveInRequest->update($validated);

        return response()->json(['message' => 'Move-in request updated successfully.']);
    }

    public function index()
    {
        $moveInRequests = MoveInRequest::all();
        return response()->json($moveInRequests);
    }

    public function list()
    {
        $moveInRequests = MoveInRequest::with(['bed', 'property'])->get();
        return response()->json($moveInRequests);
    }

    public function listByProperty($propertyId)
    {
        $moveInRequests = MoveInRequest::where('property_id', $propertyId)->get();
        return response()->json($moveInRequests);
    }

    public function destroy($id)
    {
        try {
            $moveInRequest = MoveInRequest::findOrFail($id);
            $moveInRequest->delete();

            return response()->json([
                'message' => 'Move-in request deleted successfully.',
                'status' => 'success'
            ], 200);
        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Failed to delete move-in request.',
                'error' => $e->getMessage(),
                'status' => 'error'
            ], 500);
        }
    }

    public function cancelMoveIn($id)
    {
        try {
            $moveInRequest = MoveInRequest::findOrFail($id);

            // Update the status to cancelled
            $moveInRequest->update(['status' => 'cancelled']);

            return response()->json([
                'message' => 'Move-in request cancelled successfully.',
                'status' => 'success'
            ], 200);
        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Failed to cancel move-in request.',
                'error' => $e->getMessage(),
                'status' => 'error'
            ], 500);
        }
    }

    public function cancelAllMoveInsByBed($bedId)
    {
        try {
            // Find all move-in requests for the specified bed_id
            $moveInRequests = MoveInRequest::where('bed_id', $bedId)->get();

            if ($moveInRequests->isEmpty()) {
                return response()->json([
                    'message' => 'No move-in requests found for this bed.',
                    'status' => 'info'
                ], 200);
            }

            // Update all move-in requests to cancelled status
            $updatedCount = MoveInRequest::where('bed_id', $bedId)
                ->update(['status' => 'cancelled']);

            return response()->json([
                'message' => "Successfully cancelled {$updatedCount} move-in request(s) for bed ID: {$bedId}.",
                'status' => 'success',
                'cancelled_count' => $updatedCount
            ], 200);
        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Failed to cancel move-in requests.',
                'error' => $e->getMessage(),
                'status' => 'error'
            ], 500);
        }
    }
}
