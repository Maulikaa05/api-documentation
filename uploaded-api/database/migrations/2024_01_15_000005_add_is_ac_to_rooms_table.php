<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        // Add is_ac column to rooms table
        Schema::table('rooms', function (Blueprint $table) {
            $table->boolean('is_ac')->default(false)->after('is_active');
        });

        // Populate is_ac column based on room type features
        // Set is_ac to true if the room's room type has feature ID 11 (AC)
        DB::statement("
            UPDATE rooms
            SET is_ac = true
            WHERE room_type_id IN (
                SELECT DISTINCT rtf.room_type_id
                FROM room_type_features rtf
                WHERE rtf.room_feature_id = 11
            )
        ");
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('rooms', function (Blueprint $table) {
            $table->dropColumn('is_ac');
        });
    }
};
