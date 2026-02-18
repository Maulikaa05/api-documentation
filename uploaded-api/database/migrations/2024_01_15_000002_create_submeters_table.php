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
        Schema::create('submeters', function (Blueprint $table) {
            $table->id();
            $table->uuid('uuid')->unique();
            $table->foreignId('property_id')->constrained('properties')->onDelete('cascade');
            $table->foreignId('parent_meter_id')->constrained('meters')->onDelete('cascade');
            $table->string('name');
            $table->string('location')->nullable();
            $table->string('meter_number')->unique();
            $table->text('description')->nullable();
            $table->enum('status', ['active', 'inactive', 'maintenance'])->default('active');
            $table->decimal('last_reading', 10, 2)->nullable();
            $table->timestamp('last_reading_date')->nullable();
            $table->json('metadata')->nullable(); // For additional submeter-specific data
            $table->timestamps();

            $table->index(['property_id', 'parent_meter_id']);
            $table->index(['parent_meter_id', 'status']);
            $table->index('meter_number');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('submeters');
    }
};
