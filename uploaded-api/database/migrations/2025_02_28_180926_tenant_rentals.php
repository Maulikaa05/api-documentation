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
        Schema::create('tenant_rentals', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->onDelete('cascade');
            $table->enum('rental_type', ['Monthly', 'One-day', 'Daily']);
            $table->decimal('rent', 10, 2);
            $table->decimal('maintenance', 10, 2)->nullable();
            $table->decimal('security_deposit', 10, 2);
            $table->date('agreement_start_date');
            $table->date('move_in_date');
            $table->integer('agreement_duration')->comment('In months');
            $table->integer('lock_in_period')->nullable();
            $table->integer('notice_period');
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('tenant_rentals');
    }
};
