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
        Schema::table('due_payments', function (Blueprint $table) {
            $table->decimal('original_rent', 10, 2)->nullable()->after('move_in_date');
            $table->unsignedBigInteger('property_id')->nullable()->after('original_rent');
            $table->foreign('property_id')->references('id')->on('properties')->onDelete('set null');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('due_payments', function (Blueprint $table) {
            $table->dropForeign(['property_id']);
            $table->dropColumn(['original_rent', 'property_id']);
        });
    }
};
