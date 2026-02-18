<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('daily_meter_readings', function (Blueprint $table) {
            // Drop the existing unique constraint
            $table->dropUnique('unique_meter_submeter_daily_reading');
            
            // Add a new unique constraint that handles nullable meter_id properly
            // For main meters: (meter_id, null, reading_date) is unique
            // For submeters: (null, submeter_id, reading_date) is unique
            $table->unique(['meter_id', 'submeter_id', 'reading_date'], 'unique_meter_submeter_daily_reading_v2');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('daily_meter_readings', function (Blueprint $table) {
            // Drop the new unique constraint
            $table->dropUnique('unique_meter_submeter_daily_reading_v2');
            
            // Restore the previous unique constraint
            $table->unique(['meter_id', 'submeter_id', 'reading_date'], 'unique_meter_submeter_daily_reading');
        });
    }
};
