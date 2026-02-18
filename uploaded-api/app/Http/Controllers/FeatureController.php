<?php

namespace App\Http\Controllers;

use App\Models\RoomFeature;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class FeatureController extends Controller
{
    public function list(): JsonResponse
    {
    return response()->json(RoomFeature::all());
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'description' => 'required|string|max:255',
        ]);

        $feature = RoomFeature::create($validated);

        return response()->json($feature, 201);
    }

    public function show(RoomFeature $feature): JsonResponse
    {
        return response()->json($feature);
    }

    public function update(Request $request, RoomFeature $feature): JsonResponse
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'description' => 'required|string|max:255',
        ]);

        $feature->update($validated);

        return response()->json($feature);
    }

    public function destroy(RoomFeature $feature): JsonResponse
    {
        $feature->delete();

        return response()->json(null, 204);
    }
}
