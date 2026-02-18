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
        Schema::table('move_in_requests', function (Blueprint $table) {
            $table->decimal('booking_amount', 10, 2)->nullable()->after('booked_date');
            $table->date('move_in_expiry_date')->nullable()->after('booking_amount');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('move_in_requests', function (Blueprint $table) {
            $table->dropColumn(['booking_amount', 'move_in_expiry_date']);
        });
    }
}; 