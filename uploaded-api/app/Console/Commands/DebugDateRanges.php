<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use App\Models\TenantsElectricity;
use App\Models\Electricity;

class DebugDateRanges extends Command
{
    protected $signature = 'debug:date-ranges {room_id}';
    protected $description = 'Check created_at and billing_date for room electricity records';

    public function handle()
    {
        $roomId = $this->argument('room_id');
        $this->info("Checking dates for Room ID: $roomId");

        $electricity = Electricity::where('room_id', $roomId)->latest()->get();

        foreach ($electricity as $el) {
            $this->line("Electricity ID: {$el->id}");
            $this->line("Created At: {$el->created_at}");
            $this->line("Units: {$el->unit_consumed}");

            $tenantsEl = TenantsElectricity::where('electricity_id', $el->id)->get();
            foreach ($tenantsEl as $te) {
                $this->line("  - TenantElectricity ID: {$te->id} | Tenant ID: {$te->tenant_id} | Created At: {$te->created_at} | Billing Date: {$te->billing_date} | Units: {$te->unit_consumed}");
            }
            $this->line("-------------------");
        }
        return 0;
    }
}
