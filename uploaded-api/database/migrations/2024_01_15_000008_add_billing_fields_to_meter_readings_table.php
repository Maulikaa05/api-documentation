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
        Schema::table('meter_readings', function (Blueprint $table) {
            $table->decimal('daily_rate', 8, 2)->default(15.00)->after('consumption');
            $table->decimal('total_amount', 10, 2)->nullable()->after('daily_rate');
            $table->boolean('is_processed')->default(false)->after('total_amount');
            $table->foreignId('daily_reading_id')->nullable()->constrained('daily_meter_readings')->onDelete('set null')->after('is_processed');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('meter_readings', function (Blueprint $table) {
            $table->dropColumn(['daily_rate', 'total_amount', 'is_processed', 'daily_reading_id']);
        });
    }
};
