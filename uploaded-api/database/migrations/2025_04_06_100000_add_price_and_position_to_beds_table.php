<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

class AddPriceAndPositionToBedsTable extends Migration
{
    public function up()
    {
        Schema::table('beds', function (Blueprint $table) {
            $table->float('price')->default(0)->after('name');
            $table->enum('position', ['lower', 'upper'])->nullable()->after('price');
        });
    }

    public function down()
    {
        Schema::table('beds', function (Blueprint $table) {
            $table->dropColumn(['price', 'position']);
        });
    }
}
