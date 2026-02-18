<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

class AddBunkerFieldsToRoomTypesTable extends Migration
{
    public function up()
    {
        Schema::table('room_types', function (Blueprint $table) {
            $table->boolean('is_bunker')->default(false)->after('name');
            $table->float('lower_price')->default(0)->after('is_bunker');
            $table->float('upper_price')->default(0)->after('lower_price');
            $table->integer('lower_capacity')->default(0)->after('upper_price');
            $table->integer('upper_capacity')->default(0)->after('lower_capacity');
            $table->float('price')->default(0)->change();
            $table->integer('capacity')->default(0)->change();
        });
    }

    public function down()
    {
        Schema::table('room_types', function (Blueprint $table) {
            $table->dropColumn([
                'is_bunker',
                'lower_price',
                'upper_price',
                'lower_capacity',
                'upper_capacity',
            ]);
        });
    }
}
