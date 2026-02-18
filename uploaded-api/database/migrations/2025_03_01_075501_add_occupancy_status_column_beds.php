<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('beds', function (Blueprint $table) {
            $table->enum('occupancy_status', ['MOVE_IN', 'VACANT', 'MOVEOUT', 'OCCUPIED'])
                  ->default('VACANT');
        });
    }

    public function down(): void
    {
        Schema::table('beds', function (Blueprint $table) {
            $table->dropColumn('occupancy_status');
        });
    }
};

