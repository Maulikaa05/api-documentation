<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;
use App\Models\Submeter;
use App\Models\MeterRoomConnection;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * Fixes incorrect meterable_id in meter_room_connections table where
     * submeter connections have parent_meter_id instead of submeter_id.
     */
    public function up(): void
    {
        // Get all submeter connections
        $submeterConnections = DB::table('meter_room_connections')
            ->where('meterable_type', 'App\\Models\\Submeter')
            ->get();

        $fixed = 0;
        $skipped = 0;
        $errors = [];

        foreach ($submeterConnections as $connection) {
            $currentMeterableId = $connection->meterable_id;

            // Check if meterable_id exists in submeters table (correct)
            $submeter = DB::table('submeters')
                ->where('id', $currentMeterableId)
                ->first();

            // If it's already a valid submeter ID, skip
            if ($submeter) {
                continue;
            }

            // Check if meterable_id exists in meters table (incorrect - it's a parent meter ID)
            $parentMeter = DB::table('meters')
                ->where('id', $currentMeterableId)
                ->first();

            if (!$parentMeter) {
                // Neither a submeter nor a meter - skip with warning
                $errors[] = "Connection ID {$connection->id} has invalid meterable_id: {$currentMeterableId}";
                $skipped++;
                continue;
            }

            // Find submeter(s) with this parent_meter_id
            $submeters = DB::table('submeters')
                ->where('parent_meter_id', $currentMeterableId)
                ->get();

            if ($submeters->isEmpty()) {
                $errors[] = "No submeter found for parent_meter_id: {$currentMeterableId} (Connection ID: {$connection->id})";
                $skipped++;
                continue;
            }

            if ($submeters->count() > 1) {
                // Multiple submeters with same parent - try to find the correct one by room
                // Check if any of these submeters already have a connection to this room
                $correctSubmeter = null;
                foreach ($submeters as $sm) {
                    $existingConnection = DB::table('meter_room_connections')
                        ->where('meterable_type', 'App\\Models\\Submeter')
                        ->where('meterable_id', $sm->id)
                        ->where('room_id', $connection->room_id)
                        ->where('id', '!=', $connection->id)
                        ->first();

                    if ($existingConnection) {
                        // This submeter already has a connection to this room, skip
                        continue;
                    }

                    // Use the first submeter found (or could use other logic)
                    if (!$correctSubmeter) {
                        $correctSubmeter = $sm;
                    }
                }

                if (!$correctSubmeter) {
                    $correctSubmeter = $submeters->first();
                }

                // Update the connection
                DB::table('meter_room_connections')
                    ->where('id', $connection->id)
                    ->update([
                        'meterable_id' => $correctSubmeter->id,
                        'updated_at' => now()
                    ]);

                $fixed++;
            } else {
                // Only one submeter with this parent - safe to update
                $correctSubmeter = $submeters->first();

                DB::table('meter_room_connections')
                    ->where('id', $connection->id)
                    ->update([
                        'meterable_id' => $correctSubmeter->id,
                        'updated_at' => now()
                    ]);

                $fixed++;
            }
        }

        // Log results
        if ($fixed > 0 || $skipped > 0 || !empty($errors)) {
            \Log::info("Fixed submeter connections: {$fixed} fixed, {$skipped} skipped", [
                'errors' => $errors
            ]);
        }
    }

    /**
     * Reverse the migrations.
     *
     * Note: This cannot be fully reversed as we don't know which parent_meter_id
     * was originally used. This migration is meant to be a one-time fix.
     */
    public function down(): void
    {
        // Cannot safely reverse this migration
        // The original incorrect parent_meter_id values are not stored
    }
};
