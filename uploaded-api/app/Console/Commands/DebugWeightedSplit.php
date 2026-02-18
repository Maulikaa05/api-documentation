<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use App\Models\Electricity;
use App\Models\TenantBed;
use Carbon\Carbon;

class DebugWeightedSplit extends Command
{
    protected $signature = 'debug:weighted-split {room_id}';
    protected $description = 'Trace weighted split calculation';

    public function handle()
    {
        $roomId = $this->argument('room_id');
        $electricityRecords = Electricity::where('room_id', $roomId)->with('tenantsElectricity')->get();

        foreach ($electricityRecords as $electricity) {
            $this->info("Electricity ID: {$electricity->id} | Created At: {$electricity->created_at} | Units: {$electricity->unit_consumed}");

            $createdAt = $electricity->created_at;
            $billingPeriodStart = $createdAt->copy()->startOfMonth();
            $billingPeriodEnd = $createdAt->copy()->endOfMonth();

            if ($createdAt->day < 10) {
                $billingPeriodStart = $createdAt->copy()->subMonth()->startOfMonth();
                $billingPeriodEnd = $createdAt->copy()->subMonth()->endOfMonth();
            }

            $this->comment("  Billing Period: {$billingPeriodStart->toDateString()} to {$billingPeriodEnd->toDateString()}");

            $tenantsElectricity = $electricity->tenantsElectricity;

            foreach ($tenantsElectricity as $te) {
                $bed = TenantBed::where('tenant_id', $te->tenant_id)->latest()->first();

                $days = 0;
                $debugMsg = "";
                if ($bed) {
                    $moveIn = Carbon::parse($bed->move_in_date);
                    $moveOut = $bed->move_out_date ? Carbon::parse($bed->move_out_date) : Carbon::now();

                    $debugMsg .= "MoveIn: {$moveIn->toDateString()}, MoveOut: {$moveOut->toDateString()}. ";

                    // Cap moveOut at billing period end
                    $effectiveMoveOut = $moveOut->copy();
                    if ($effectiveMoveOut->gt($billingPeriodEnd)) {
                        $effectiveMoveOut = $billingPeriodEnd;
                    }

                    // Start counting from moveIn or PeriodStart, whichever is later
                    $start = $moveIn->gt($billingPeriodStart) ? $moveIn : $billingPeriodStart;

                    $debugMsg .= "Active Window: {$start->toDateString()} to {$effectiveMoveOut->toDateString()}. ";

                    if ($start->lte($effectiveMoveOut)) {
                        $days = $start->diffInDays($effectiveMoveOut) + 1;
                    } else {
                        $debugMsg .= "Start > MoveOut (No overlap). ";
                    }
                } else {
                    $debugMsg .= "No Bed Record. ";
                }

                $fallbackTriggered = false;
                if ($days <= 0) {
                    $days = $billingPeriodEnd->day; // SIMULATING THE BUG
                    $fallbackTriggered = true;
                }

                $this->line("    Tenant: {$te->tenant_id} | Days: {$days} " . ($fallbackTriggered ? "[FALLBACK TRIGGERED]" : "") . " | Info: $debugMsg");
            }
            $this->newLine();
        }
        return 0;
    }
}
