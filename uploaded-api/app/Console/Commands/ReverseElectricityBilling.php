<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use App\Models\DailyMeterReading;
use App\Models\ElectricityBilling;
use App\Models\TenantsElectricity;
use Illuminate\Support\Facades\DB;
use Carbon\Carbon;

class ReverseElectricityBilling extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'billing:reverse {property_id} {month} {year}';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Reverse electricity billing process: delete billings and reset reading status.';

    /**
     * Execute the console command.
     *
     * @return int
     */
    public function handle()
    {
        $propertyId = $this->argument('property_id');
        $month = $this->argument('month');
        $year = $this->argument('year');

        // Calculate start and end dates
        $startDate = Carbon::createFromDate($year, $month, 1)->startOfMonth()->format('Y-m-d');
        $endDate = Carbon::createFromDate($year, $month, 1)->endOfMonth()->format('Y-m-d');

        $this->info("Reversing billing for Property ID: {$propertyId} for {$month}/{$year}");
        $this->info("Date Range: {$startDate} to {$endDate}");

        if (!$this->confirm('Do you wish to continue? This will DELETE billing records.', true)) {
            return Command::SUCCESS;
        }

        DB::transaction(function () use ($propertyId, $startDate, $endDate) {
            // Get relevant Daily Readings IDs
            $readingIds = DailyMeterReading::where('property_id', $propertyId)
                ->whereBetween('reading_date', [$startDate, $endDate])
                ->pluck('id');

            if ($readingIds->isEmpty()) {
                $this->warn("No readings found for Property {$propertyId} in the specified date range.");
                return;
            }

            $count = $readingIds->count();
            $this->info("Found {$count} daily meter readings.");

            // 1. Delete Electricity Billings
            $deletedBillings = ElectricityBilling::whereIn('daily_reading_id', $readingIds)->delete();
            $this->line("- Deleted {$deletedBillings} electricity billing records.");

            // 2. Delete Tenants Electricities
            $deletedTenantElec = TenantsElectricity::whereIn('daily_reading_id', $readingIds)->delete();
            $this->line("- Deleted {$deletedTenantElec} tenant electricity records.");

            // 3. Update Daily Meter Readings status
            $updatedReadings = DailyMeterReading::whereIn('id', $readingIds)
                ->update(['status' => 'pending']);
            $this->line("- Updated status to 'pending' for {$updatedReadings} daily meter readings.");
        });

        $this->info('Billing reversal completed successfully.');

        return Command::SUCCESS;
    }
}
