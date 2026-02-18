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
        Schema::create('move_in_requests', function (Blueprint $table) {
            $table->id();
            $table->string('booker_name');
            $table->string('contact_number');
            $table->date('move_in_date');
            $table->date('booked_date');
            $table->unsignedBigInteger('bed_id');
            $table->unsignedBigInteger('property_id');
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('move_in_requests');
    }
};
