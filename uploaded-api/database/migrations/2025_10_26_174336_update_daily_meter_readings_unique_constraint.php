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
            $table->dropUnique('unique_meter_daily_reading');
            
            // Add a new unique constraint that includes submeter_id
            $table->unique(['meter_id', 'submeter_id', 'reading_date'], 'unique_meter_submeter_daily_reading');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('daily_meter_readings', function (Blueprint $table) {
            // Drop the new unique constraint
            $table->dropUnique('unique_meter_submeter_daily_reading');
            
            // Restore the original unique constraint
            $table->unique(['meter_id', 'reading_date'], 'unique_meter_daily_reading');
        });
    }
};
