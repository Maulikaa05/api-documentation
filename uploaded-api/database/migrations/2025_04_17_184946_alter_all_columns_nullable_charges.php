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
        Schema::table('charge_details', function (Blueprint $table) {
            // Make all columns nullable
            $table->string('charge_type')->nullable()->change();
            $table->decimal('amount', 8, 2)->nullable()->change();
            $table->enum('repetition', ['one-time', 'monthly', 'yearly'])->nullable()->change();
            $table->integer('grace_period')->nullable()->change();
    });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('charge_details', function (Blueprint $table) {
            // Revert the columns to their original state
            $table->string('charge_type')->nullable(false)->change();
            $table->decimal('amount', 8, 2)->nullable(false)->change();
            $table->enum('repetition', ['one-time', 'monthly', 'yearly'])->nullable(false)->change();
            $table->integer('grace_period')->nullable(false)->change();
        });
    }
};
