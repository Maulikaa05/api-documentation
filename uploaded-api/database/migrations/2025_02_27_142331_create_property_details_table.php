<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up()
    {
        Schema::create('property_details', function (Blueprint $table) {
            $table->id();
            $table->foreignId('property_id')->constrained()->onDelete('cascade'); // Foreign key to properties table
            $table->enum('occupant_gender', ['male', 'female', 'unisex'])->nullable(); // Tenant gender
            $table->enum('best_suited', ['Student', 'Working Professional', 'both'])->nullable(); // Tenant gender
            $table->timestamps();
        });
    }

    public function down()
    {
        Schema::dropIfExists('property_details');
    }
};
