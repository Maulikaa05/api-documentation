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
            // Make meter_id nullable
            $table->foreignId('meter_id')->nullable()->change();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('daily_meter_readings', function (Blueprint $table) {
            // Revert meter_id to not nullable
            $table->foreignId('meter_id')->nullable(false)->change();
        });
    }
};
