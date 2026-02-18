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
            $table->float('one_month_advance')->nullable()->after('advance');
            $table->float('daily_advance')->nullable()->after('one_month_advance');
        });
        Schema::table('room_types', function (Blueprint $table) {
            $table->float('advance_upper')->nullable()->after('advance');
            $table->float('advance_lower')->nullable()->after('advance_upper');
            $table->float('one_month_advance')->nullable()->after('advance');
            $table->float('one_month_advance_lower')->nullable()->after('one_month_advance');
            $table->float('one_month_advance_upper')->nullable()->after('one_month_advance_lower');
            $table->float('daily_advance')->nullable()->after('one_month_advance');
            $table->float('daily_advance_lower')->nullable()->after('daily_advance');
            $table->float('daily_advance_upper')->nullable()->after('daily_advance_lower');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('beds', function (Blueprint $table) {
            //
        });
    }
};
