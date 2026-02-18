<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use App\Models\TenantsElectricity;

class FixElectricityUnits extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'fix:electricity-units {room_id?}';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Backfill missing unit_consumed in tenants_electricity table based on parent electricity records';

    /**
     * Execute the console command.
     *
     * @return int
     */
    public function handle()
    {
        $this->info('Starting electricity units fix...');

        $updatedCount = 0;
        $roomId = $this->argument('room_id');

        // Get all Electricity records, optionally filtered by room_id
        $query = \App\Models\Electricity::with('tenantsElectricity');

        if ($roomId) {
            $this->info("Filtering for Room ID: {$roomId}");
            $query->where('room_id', $roomId);
        }

        $electricityRecords = $query->get();

        $bar = $this->output->createProgressBar($electricityRecords->count());
        $bar->start();

        foreach ($electricityRecords as $electricity) {
            $totalUnits = $electricity->unit_consumed;
            $tenantsElectricity = $electricity->tenantsElectricity;

            // 1. Deduplicate Tenants (Keep one per tenant_id, delete others)
            $uniqueTenants = $tenantsElectricity->unique('tenant_id');
            if ($tenantsElectricity->count() > $uniqueTenants->count()) {
                $idsToKeep = $uniqueTenants->pluck('id')->toArray();
                $idsToDelete = $tenantsElectricity->pluck('id')->diff($idsToKeep);
                \App\Models\TenantsElectricity::destroy($idsToDelete);

                // Refresh collection
                $tenantsElectricity = $uniqueTenants;
            }

            // Determine Billing Period
            // Assuming electricity record is created in the current month for the PREVIOUS month's usage
            $createdAt = $electricity->created_at;
            // Determine Billing Frequency (Daily vs Monthly)
            // If there are many records in the same month, it's Daily.
            $recordsInMonth = \App\Models\Electricity::where('room_id', $electricity->room_id)
                ->whereYear('created_at', $createdAt->year)
                ->whereMonth('created_at', $createdAt->month)
                ->count();

            $isDaily = $recordsInMonth > 3;

            if ($isDaily) {
                // DAILY/High Frequency:
                // usage is for the specific time of reading (or just present now).
                // Do NOT shift to previous month.
                // Window is effectively just the creation date.
                $billingPeriodStart = $createdAt->copy()->startOfDay();
                $billingPeriodEnd = $createdAt->copy()->endOfDay();
            } else {
                // MONTHLY/Low Frequency:
                // usage is likely for the whole previous period.
                // Keep existing logic: if early in month, assume it's for previous month.
                $billingPeriodStart = $createdAt->copy()->startOfMonth();
                $billingPeriodEnd = $createdAt->copy()->endOfMonth();

                if ($createdAt->day < 10) {
                    $billingPeriodStart = $createdAt->copy()->subMonth()->startOfMonth();
                    $billingPeriodEnd = $createdAt->copy()->subMonth()->endOfMonth();
                }
            }

            // Calculate Days Stayed for each Tenant
            $tenantDays = [];
            $totalDays = 0;

            foreach ($tenantsElectricity as $te) {
                // Find TenantBed history SPECIFIC TO THIS ROOM
                $bed = \App\Models\TenantBed::where('tenant_id', $te->tenant_id)
                    ->where('room_id', $electricity->room_id)
                    ->latest()
                    ->first();

                $days = 0;
                if ($bed) {
                    $moveIn = \Carbon\Carbon::parse($bed->move_in_date);
                    $moveOut = $bed->move_out_date ? \Carbon\Carbon::parse($bed->move_out_date) : \Carbon\Carbon::now();

                    // Cap moveOut at billing period end
                    if ($moveOut->gt($billingPeriodEnd)) {
                        $moveOut = $billingPeriodEnd;
                    }

                    // Start counting from moveIn or PeriodStart, whichever is later
                    $start = $moveIn->gt($billingPeriodStart) ? $moveIn : $billingPeriodStart;

                    if ($start->lte($moveOut)) {
                        $days = $start->diffInDays($moveOut) + 1; // Inclusive
                    }
                }

                // Ensure we don't have negative days
                if ($days < 0)
                    $days = 0;

                $tenantDays[$te->id] = $days;
                $totalDays += $days;
            }

            // Calculate and Update
            if ($totalDays > 0) {
                foreach ($tenantsElectricity as $te) {
                    $days = $tenantDays[$te->id];
                    $share = ($days / $totalDays) * $totalUnits;

                    // Check mismatch
                    $expectedBill = $share * 15;

                    if (abs($te->unit_consumed - $share) > 0.001 || abs(($te->bill ?? 0) - $expectedBill) > 0.1) {
                        $te->unit_consumed = $share;
                        $te->bill = $expectedBill;
                        $te->save();
                        $updatedCount++;
                    }
                }
            } else {
                // All tenants have 0 days. Set all to 0.
                foreach ($tenantsElectricity as $te) {
                    if ($te->unit_consumed > 0 || $te->bill > 0) {
                        $te->unit_consumed = 0;
                        $te->bill = 0;
                        $te->save();
                        $updatedCount++;
                    }
                }
            }

            $bar->advance();
        }

        $bar->finish();
        $this->newLine();

        $this->info("Successfully fixed units for {$updatedCount} records.");

        return 0;
    }
}
