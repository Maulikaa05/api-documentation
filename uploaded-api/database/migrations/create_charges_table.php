<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up()
    {
        Schema::create('charge_details', function (Blueprint $table) {
            $table->id();
            $table->foreignId('property_id')->constrained()->onDelete('cascade');
            $table->string('charge_type'); // Example: "Maintenance", "Service Fee", etc.
            $table->decimal('amount', 10, 2);
            $table->enum('repetition', ['one-time', 'monthly']);
            $table->integer('grace_period')->nullable();
            $table->timestamps();
        });
    }

    public function down()
    {
        Schema::dropIfExists('charge_details');
    }
};
