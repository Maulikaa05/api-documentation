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
        Schema::create('meter_room_connections', function (Blueprint $table) {
            $table->id();
            $table->uuid('uuid')->unique();
            $table->morphs('meterable'); // 'meterable_id' and 'meterable_type' for polymorphic relationship
            $table->foreignId('room_id')->constrained('rooms')->onDelete('cascade');
            $table->enum('connection_type', ['main_meter', 'submeter'])->default('main_meter');
            $table->boolean('is_active')->default(true);
            $table->timestamp('connected_at')->useCurrent();
            $table->timestamp('disconnected_at')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->unique(['meterable_id', 'meterable_type', 'room_id'], 'unique_meter_room_connection');
            $table->index(['room_id', 'is_active']);
            $table->index(['meterable_id', 'meterable_type', 'is_active'], 'meter_room_connections_meterable_active_idx');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('meter_room_connections');
    }
};
