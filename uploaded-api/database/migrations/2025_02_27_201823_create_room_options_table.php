<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up()
    {
        Schema::create('room_options', function (Blueprint $table) {
            $table->id();
            $table->foreignId('room_type_id')->constrained()->onDelete('cascade');
            $table->integer('security_deposit');
            $table->integer('agreement_duration');
            $table->integer('lockin_period');
            $table->integer('notice_period');
            $table->timestamps();
        });
    }

    public function down()
    {
        Schema::dropIfExists('room_options');
    }
};
