<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;
use App\Models\Property;
use App\Models\Access;

class CheckPropertyOwnership
{
    /**
     * Handle an incoming request.
     */
    public function handle(Request $request, Closure $next): Response
    {
        $uuid = $request->route('uuid'); // Get property UUID from route
        $userId = auth()->id(); // Get authenticated user ID

        // Find the property by UUID
        $property = Property::where('uuid', $uuid)->first();

        if (!$property) {
            return response()->json(['message' => 'Property not found.'], 404);
        }


        // Check if the user has access to this property
        $hasAccess = Access::where('user_id', $userId)
                           ->where('property_id', $property->id)
                           ->exists();

        if (!$hasAccess) {
            return response()->json(['message' => 'Unauthorized: You do not have access to this property.'], 403);
        }

        // Add the property to the request for further use in controllers
        $request->merge(['property' => $property]);

        return $next($request);
    }
}
