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
        Schema::table('tenant_beds', function (Blueprint $table) {
            $table->string('move_in_date')->after('bed_id');
            $table->string('move_out_date')->after('move_in_date')->nullable();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('tenant_beds', function (Blueprint $table) {
            $table->dropColumn('move_in_date');
            $table->dropColumn('move_out_date');
        });
    }
};
