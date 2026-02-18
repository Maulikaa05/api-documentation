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
        Schema::create('electricity_billings', function (Blueprint $table) {
            $table->id();
            $table->uuid('uuid')->unique();
            $table->foreignId('property_id')->constrained('properties')->onDelete('cascade');
            $table->foreignId('meter_id')->constrained('meters')->onDelete('cascade');
            $table->foreignId('submeter_id')->nullable()->constrained('submeters')->onDelete('cascade');
            $table->foreignId('tenant_id')->constrained('tenants')->onDelete('cascade');
            $table->foreignId('room_id')->constrained('rooms')->onDelete('cascade');
            $table->foreignId('daily_reading_id')->constrained('daily_meter_readings')->onDelete('cascade');
            $table->date('billing_date');
            $table->decimal('units_consumed', 10, 2);
            $table->decimal('rate_per_unit', 8, 2);
            $table->decimal('amount_per_tenant', 10, 2);
            $table->enum('billing_type', ['main_meter', 'submeter', 'ac_room'])->default('main_meter');
            $table->boolean('is_paid')->default(false);
            $table->timestamp('paid_at')->nullable();
            $table->text('payment_notes')->nullable();
            $table->timestamps();

            $table->index(['property_id', 'billing_date']);
            $table->index(['tenant_id', 'billing_date']);
            $table->index(['room_id', 'billing_date']);
            $table->index(['billing_date', 'is_paid']);
            $table->index(['meter_id', 'billing_date']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('electricity_billings');
    }
};
