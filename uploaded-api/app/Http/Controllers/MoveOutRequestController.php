<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use App\Models\MoveOutRequest;

class MoveOutRequestController extends Controller
{
    public function create()
    {
        return view('move_out_requests.create');
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'bed_id' => 'required|string|exists:beds,id',
            'tenant_id' => 'required|integer|exists:tenants,id',
            'moveout_date' => 'required|date',
            'property_id' => 'required|integer|exists:properties,id',
            'moveout_reason' => 'required|string',
        ]);

        $validated['status'] = 'pending';
        MoveOutRequest::create($validated);

        return response()->json(['message' => 'Move-out request created successfully.']);
    }

    public function update(Request $request, $id)
    {
        $validated = $request->validate([
            'bed_id' => 'sometimes|integer|exists:beds,id',
            'tenant_id' => 'sometimes|integer|exists:tenants,id',
            'moveout_date' => 'sometimes|date',
            'status' => 'sometimes|string|max:255',
            'property_id' => 'sometimes|integer|exists:properties,id',
            'moveout_reason' => 'sometimes|string',
        ]);

        $moveOutRequest = MoveOutRequest::findOrFail($id);
        $moveOutRequest->update($validated);

        return response()->json(['message' => 'Move-out request updated successfully.']);
    }

    public function index()
    {
        $moveOutRequests = MoveOutRequest::all();
        return response()->json($moveOutRequests);
    }

    public function list()
    {
        $moveOutRequests = MoveOutRequest::with(['bed', 'tenant', 'property'])->get();

        // Calculate refund amount for each request
        $moveOutRequests->transform(function ($request) {
            if ($request->bed && $request->bed->advance) {
                $createdAt = \Carbon\Carbon::parse($request->created_at);
                $moveOutDate = \Carbon\Carbon::parse($request->moveout_date);

                // Check if move-out is in the same month as the request
                $isSameMonth = $createdAt->format('Y-m') === $moveOutDate->format('Y-m');

                if ($isSameMonth) {
                    // Same month move-out -> Half Refund
                    $request->refund_amount = $request->bed->advance / 2;
                    $request->refund_type = 'Half Refund (Same Month)';
                } else {
                    // Next month (or future) move-out
                    // Check if request was made on or before the 15th of the request month
                    if ($createdAt->day <= 15) {
                        $request->refund_amount = $request->bed->advance;
                        $request->refund_type = 'Full Refund';
                    } else {
                        $request->refund_amount = $request->bed->advance / 2;
                        $request->refund_type = 'Half Refund (Late Notice)';
                    }
                }
            } else {
                $request->refund_amount = 0;
                $request->refund_type = 'N/A';
            }
            return $request;
        });

        return response()->json($moveOutRequests);
    }

    public function listByProperty($propertyId)
    {
        $moveOutRequests = MoveOutRequest::with(['bed', 'tenant', 'property'])
            ->where('property_id', $propertyId)
            ->get();

        // Calculate refund amount for each request
        $moveOutRequests->transform(function ($request) {
            if ($request->bed && $request->bed->advance) {
                $createdAt = \Carbon\Carbon::parse($request->created_at);
                $moveOutDate = \Carbon\Carbon::parse($request->moveout_date);

                // Check if move-out is in the same month as the request
                $isSameMonth = $createdAt->format('Y-m') === $moveOutDate->format('Y-m');

                if ($isSameMonth) {
                    // Same month move-out -> Half Refund
                    $request->refund_amount = $request->bed->advance / 2;
                    $request->refund_type = 'Half Refund (Same Month)';
                } else {
                    // Next month (or future) move-out
                    // Check if request was made on or before the 15th of the request month
                    if ($createdAt->day <= 15) {
                        $request->refund_amount = $request->bed->advance;
                        $request->refund_type = 'Full Refund';
                    } else {
                        $request->refund_amount = $request->bed->advance / 2;
                        $request->refund_type = 'Half Refund (Late Notice)';
                    }
                }
            } else {
                $request->refund_amount = 0;
                $request->refund_type = 'N/A';
            }
            return $request;
        });

        return response()->json($moveOutRequests);
    }

    public function destroy($id)
    {
        try {
            $moveOutRequest = MoveOutRequest::findOrFail($id);
            $moveOutRequest->delete();

            return response()->json([
                'message' => 'Move-out request deleted successfully.',
                'status' => 'success'
            ], 200);
        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Failed to delete move-out request.',
                'error' => $e->getMessage(),
                'status' => 'error'
            ], 500);
        }
    }

    public function cancelMoveOut($id)
    {
        try {
            $moveOutRequest = MoveOutRequest::findOrFail($id);

            // Update the status to cancelled
            $moveOutRequest->update(['status' => 'cancelled']);

            return response()->json([
                'message' => 'Move-out request cancelled successfully.',
                'status' => 'success'
            ], 200);
        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Failed to cancel move-out request.',
                'error' => $e->getMessage(),
                'status' => 'error'
            ], 500);
        }
    }

    public function cancelAllMoveOutsByBed($bedId)
    {
        try {
            // Find all move-out requests for the specified bed_id
            $moveOutRequests = MoveOutRequest::where('bed_id', $bedId)->get();

            if ($moveOutRequests->isEmpty()) {
                return response()->json([
                    'message' => 'No move-out requests found for this bed.',
                    'status' => 'info'
                ], 200);
            }

            // Update all move-out requests to cancelled status
            $updatedCount = MoveOutRequest::where('bed_id', $bedId)
                ->update(['status' => 'cancelled']);

            return response()->json([
                'message' => "Successfully cancelled {$updatedCount} move-out request(s) for bed ID: {$bedId}.",
                'status' => 'success',
                'cancelled_count' => $updatedCount
            ], 200);
        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Failed to cancel move-out requests.',
                'error' => $e->getMessage(),
                'status' => 'error'
            ], 500);
        }
    }
}
