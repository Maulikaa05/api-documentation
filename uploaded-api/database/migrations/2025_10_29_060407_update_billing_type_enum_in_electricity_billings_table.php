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
        Schema::table('electricity_billings', function (Blueprint $table) {
            $table->enum('billing_type', ['main_meter', 'submeter', 'ac_room', 'main_meter_ac', 'submeter_ac'])
                  ->default('main_meter')
                  ->change();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('electricity_billings', function (Blueprint $table) {
            $table->enum('billing_type', ['main_meter', 'submeter', 'ac_room'])
                  ->default('main_meter')
                  ->change();
        });
    }
};
