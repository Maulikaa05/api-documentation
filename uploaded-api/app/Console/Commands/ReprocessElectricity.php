<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use App\Models\DailyMeterReading;
use App\Models\ElectricityBilling;
use App\Models\TenantsElectricity;
use App\Models\Meter;
use App\Models\Submeter;
use App\Http\Controllers\Api\DailyMeterReadingController;
use Illuminate\Support\Facades\DB;
use Carbon\Carbon;

class ReprocessElectricity extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'electricity:reprocess {property_id} {month : Format YYYY-MM}';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Clean up data corruption and reprocess electricity bills for a specific month';

    /**
     * Execute the console command.
     *
     * @return int
     */
    public function handle()
    {
        $propertyId = $this->argument('property_id');
        $month = $this->argument('month');

        $startDate = Carbon::createFromFormat('Y-m', $month)->startOfMonth();
        $endDate = Carbon::createFromFormat('Y-m', $month)->endOfMonth();

        $this->info("Starting Reprocessing for Property {$propertyId} - Month: {$month}");

        // Confirmation skipped for automation
        // if (!$this->confirm("This will DELETE existing bills and RESET readings for {$month}. Are you sure?")) {
        //    return 1;
        // }

        DB::beginTransaction();

        try {
            // 1. DELETE 5 Invalid Connections (Hardcoded for Property 7 Fix)
            if ($propertyId == 7) {
                $this->info("Cleaning up invalid connections for Property 7...");
                $invalidConnections = [
                    ['meter_id' => 181, 'room_id' => 309, 'type' => 'App\Models\Meter'],
                    ['meter_id' => 181, 'room_id' => 310, 'type' => 'App\Models\Meter'],
                    ['meter_id' => 182, 'room_id' => 311, 'type' => 'App\Models\Meter'],
                    ['meter_id' => 182, 'room_id' => 312, 'type' => 'App\Models\Meter'],
                    ['meter_id' => 186, 'room_id' => 317, 'type' => 'App\Models\Meter'],
                ];

                foreach ($invalidConnections as $conn) {
                    DB::table('meter_room_connections')
                        ->where('meterable_id', $conn['meter_id'])
                        ->where('meterable_type', $conn['type'])
                        ->where('room_id', $conn['room_id'])
                        ->delete();
                }
                $this->info("Invalid connections removed.");
            }

            // 2. Identify Readings for the Month
            $readings = DailyMeterReading::where('property_id', $propertyId)
                ->whereBetween('reading_date', [$startDate, $endDate])
                ->get();

            $readingIds = $readings->pluck('id');
            $this->info("Found {$readings->count()} readings to reprocess.");

            // 3. Delete Existing Bills
            $deletedBills = ElectricityBilling::whereIn('daily_reading_id', $readingIds)->delete();
            $deletedTenantElec = TenantsElectricity::whereIn('daily_reading_id', $readingIds)->delete();

            $this->info("Deleted {$deletedBills} ElectricityBilling records.");
            $this->info("Deleted {$deletedTenantElec} TenantsElectricity records.");

            // 4. Reset Readings
            DailyMeterReading::whereIn('id', $readingIds)->update([
                'status' => 'pending',
                'ac_units' => 0,
                'non_ac_units' => 0,
                'ac_amount' => 0,
                'non_ac_amount' => 0
            ]);
            $this->info("Readings reset to 'pending'.");

            // 5. Reprocess Readings
            $this->info("Reprocessing readings...");
            $controller = new DailyMeterReadingController();

            // Re-fetch fresh models after reset
            $pendingReadings = DailyMeterReading::whereIn('id', $readingIds)->get();
            $bar = $this->output->createProgressBar($pendingReadings->count());
            $bar->start();

            foreach ($pendingReadings as $reading) {
                $controller->processReadingAndGenerateBills($reading);
                $bar->advance();
            }

            $bar->finish();
            $this->newLine();

            DB::commit();
            $this->info("SUCCESS: Reprocessing complete for {$month}!");

            return 0;

        } catch (\Exception $e) {
            DB::rollBack();
            $this->error("FAILED: " . $e->getMessage());
            return 1;
        }
    }
}
