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
            $table->decimal('rent_due', 10, 2)->nullable()->after('due_amount');
            $table->integer('washing_machine_usages')->nullable()->after('rent_due');
            $table->decimal('washing_due', 10, 2)->nullable()->after('washing_machine_usages');
            $table->integer('days_stayed')->nullable()->after('washing_due');
            $table->integer('days_in_month')->nullable()->after('days_stayed');
            $table->date('move_in_date')->nullable()->after('days_in_month');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('due_payments', function (Blueprint $table) {
            $table->dropColumn([
                'rent_due',
                'washing_machine_usages',
                'washing_due',
                'days_stayed',
                'days_in_month',
                'move_in_date',
            ]);
        });
    }
};
