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
        Schema::create('daily_meter_readings', function (Blueprint $table) {
            $table->id();
            $table->uuid('uuid')->unique();
            $table->foreignId('property_id')->constrained('properties')->onDelete('cascade');
            $table->foreignId('meter_id')->constrained('meters')->onDelete('cascade');
            $table->foreignId('submeter_id')->nullable()->constrained('submeters')->onDelete('cascade');
            $table->date('reading_date');
            $table->decimal('current_reading', 10, 2);
            $table->decimal('previous_reading', 10, 2)->nullable();
            $table->decimal('units_consumed', 10, 2)->nullable();
            $table->decimal('rate_per_unit', 8, 2)->default(15.00);
            $table->decimal('total_amount', 10, 2)->nullable();
            $table->decimal('ac_units', 10, 2)->nullable(); // For AC rooms via submeter
            $table->decimal('non_ac_units', 10, 2)->nullable(); // For non-AC rooms
            $table->decimal('ac_amount', 10, 2)->nullable();
            $table->decimal('non_ac_amount', 10, 2)->nullable();
            $table->enum('status', ['pending', 'processed', 'cancelled'])->default('pending');
            $table->foreignId('entered_by')->constrained('users')->onDelete('cascade');
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->index(['property_id', 'reading_date']);
            $table->index(['meter_id', 'reading_date']);
            $table->index(['reading_date', 'status']);
            $table->unique(['meter_id', 'reading_date'], 'unique_meter_daily_reading');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('daily_meter_readings');
    }
};
