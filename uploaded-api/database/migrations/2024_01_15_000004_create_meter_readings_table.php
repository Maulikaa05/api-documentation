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
        Schema::create('meter_readings', function (Blueprint $table) {
            $table->id();
            $table->uuid('uuid')->unique();
            $table->morphs('meterable'); // 'meterable_id' and 'meterable_type' for polymorphic relationship
            $table->decimal('reading', 10, 2);
            $table->decimal('previous_reading', 10, 2)->nullable();
            $table->decimal('consumption', 10, 2)->nullable(); // Calculated field
            $table->date('reading_date');
            $table->enum('reading_type', ['manual', 'automatic', 'estimated'])->default('manual');
            $table->text('notes')->nullable();
            $table->foreignId('recorded_by')->nullable()->constrained('users')->onDelete('set null');
            $table->json('metadata')->nullable(); // For additional reading data
            $table->timestamps();

            $table->index(['meterable_id', 'meterable_type', 'reading_date']);
            $table->index(['reading_date', 'reading_type']);
            $table->index('recorded_by');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('meter_readings');
    }
};
