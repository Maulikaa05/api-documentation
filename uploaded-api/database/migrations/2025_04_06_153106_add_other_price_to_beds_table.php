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
        Schema::table('beds', function (Blueprint $table) {
            $table->float('one_month_rent')->default(0)->after('price');
            $table->float('daily_rent')->default(0)->after('one_month_rent');
            $table->float('advance')->default(0)->after('daily_rent');
        });

        Schema::table('room_types', function (Blueprint $table) {
            // Upper bed rents
            $table->float('one_month_rent_upper')->default(0)->after('upper_price');
            $table->float('daily_rent_upper')->default(0)->after('one_month_rent_upper');

            // Lower bed rents
            $table->float('one_month_rent_lower')->default(0)->after('lower_price');
            $table->float('daily_rent_lower')->default(0)->after('one_month_rent_lower');

            // Common advance field (optional: consider upper/lower separate if needed)
            $table->float('advance')->default(0)->after('daily_rent_lower');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('beds', function (Blueprint $table) {
            $table->dropColumn([
                'one_month_rent',
                'daily_rent',
                'advance',
            ]);
        });

        Schema::table('room_types', function (Blueprint $table) {
            $table->dropColumn([
                'one_month_rent_upper',
                'daily_rent_upper',
                'one_month_rent_lower',
                'daily_rent_lower',
                'advance',
            ]);
        });
    }
};
