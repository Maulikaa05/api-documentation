<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up() {
        Schema::table('room_options', function (Blueprint $table) {
            // Drop existing foreign key
            $table->dropForeign(['room_type_id']);

            // Rename the column
            $table->renameColumn('room_type_id', 'property_id');

            // Add new foreign key reference
            $table->foreign('property_id')->references('id')->on('properties')->onDelete('cascade');
        });
    }

    public function down() {
         Schema::table('room_options', function (Blueprint $table) {
            // Drop the new foreign key
            $table->dropForeign(['property_id']);

            // Rename back to room_type_id
            $table->renameColumn('property_id', 'room_type_id');

            // Re-add the old foreign key reference
            $table->foreign('room_type_id')->references('id')->on('room_types')->onDelete('cascade');
        });
    }
};
