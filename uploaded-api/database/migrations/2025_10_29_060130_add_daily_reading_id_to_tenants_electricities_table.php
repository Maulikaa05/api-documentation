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
        Schema::table('tenants_electricities', function (Blueprint $table) {
            $table->foreignId('daily_reading_id')->nullable()->constrained('daily_meter_readings')->onDelete('cascade');
            $table->foreignId('room_id')->nullable()->constrained('rooms')->onDelete('cascade');
            $table->date('billing_date')->nullable();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('tenants_electricities', function (Blueprint $table) {
            $table->dropForeign(['daily_reading_id']);
            $table->dropForeign(['room_id']);
            $table->dropColumn(['daily_reading_id', 'room_id', 'billing_date']);
        });
    }
};
