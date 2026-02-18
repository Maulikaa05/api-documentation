<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

return new class extends Migration {
    /**
     * Run the migrations.
     * 
     * This migration populates the staff_id field in the users table
     * for existing staff members by matching email addresses.
     */
    public function up(): void
    {
        // Update users table to link staff_id based on matching email
        DB::statement("
            UPDATE users u
            INNER JOIN staff s ON u.email = s.email
            SET u.staff_id = s.id
            WHERE u.staff_id IS NULL
        ");

        // Log the number of records updated
        $updatedCount = DB::table('users')
            ->whereNotNull('staff_id')
            ->count();

        echo "Updated {$updatedCount} user records with staff_id\n";
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        // Set staff_id to null for all users
        DB::table('users')->update(['staff_id' => null]);
    }
};
