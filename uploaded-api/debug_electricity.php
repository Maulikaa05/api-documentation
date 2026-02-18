<?php
require __DIR__ . '/vendor/autoload.php';
$app = require __DIR__ . '/bootstrap/app.php';
$kernel = $app->make(Illuminate\Contracts\Console\Kernel::class);
$kernel->bootstrap();

$reading = App\Models\DailyMeterReading::with('meter')->first();
echo "Reading:\n";
print_r($reading->toArray());

$meter = App\Models\Meter::first();
echo "\nMeter:\n";
print_r($meter->toArray());
