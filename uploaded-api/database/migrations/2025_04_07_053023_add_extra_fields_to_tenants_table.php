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
        Schema::table('tenants', function (Blueprint $table) {
            $table->string('email')->unique()->nullable();
            $table->text('address')->nullable();
            $table->string('blood_group')->nullable();
            $table->string('emergency_contact')->nullable();
            $table->string('parent_contact_number')->nullable();
            $table->string('student_or_working')->nullable();
            $table->string('work_place')->nullable();
            $table->date('dob')->nullable();
            $table->string('photo')->nullable();
            $table->string('aadhar')->nullable();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            $table->dropColumn([
                'email',
                'address',
                'blood_group',
                'emergency_contact',
                'parent_contact_number',
                'student_or_working',
                'work_place',
                'dob',
                'photo',
                'aadhar'
            ]);
        });
    }
};
