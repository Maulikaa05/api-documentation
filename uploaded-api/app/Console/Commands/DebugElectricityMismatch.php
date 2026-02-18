<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use App\Models\Electricity;
use App\Models\TenantsElectricity;
use Illuminate\Support\Facades\DB;

class DebugElectricityMismatch extends Command
{
    protected $signature = 'debug:electricity-mismatch {room_id?}';
    protected $description = 'Check for mismatches between Electricity and TenantsElectricity units';

    public function handle()
    {
        $roomId = $this->argument('room_id');
        $this->info("Checking for mismatches..." . ($roomId ? " for Room ID: $roomId" : ""));

        $query = Electricity::with(['room', 'tenantsElectricity']);

        if ($roomId) {
            $query->where('room_id', $roomId);
        }

        $records = $query->get();
        $mismatches = 0;

        foreach ($records as $record) {
            $totalUnits = $record->unit_consumed;

            // Sum of tenants' units linked to this electricity record
            $tenantUnitsSum = $record->tenantsElectricity->sum('unit_consumed');

            // Allow for small floating point differences
            if (abs($totalUnits - $tenantUnitsSum) > 0.1) {
                $this->error("Mismatch found!");
                $this->line("Electricity ID: {$record->id}");
                $this->line("Room: " . ($record->room->name ?? 'Unknown') . " (ID: {$record->room_id})");
                $this->line("Date: {$record->created_at}");
                $this->line("Electricity Table Units: {$totalUnits}");
                $this->line("TenantsElectricity Sum: {$tenantUnitsSum}");
                $this->line("Difference: " . ($totalUnits - $tenantUnitsSum));
                $this->line("Tenant Count: " . $record->tenantsElectricity->count());
                $this->line("----------------------------------------");
                $mismatches++;
            }
        }

        if ($mismatches === 0) {
            $this->info("No mismatches found.");
        } else {
            $this->warn("Found {$mismatches} mismatches.");
        }

        return 0;
    }
}
