<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use App\Models\Tenant;
use App\Models\TenantsElectricity;
use Carbon\Carbon;

class DebugTenantDaily extends Command
{
    protected $signature = 'debug:tenant-daily {names*}';
    protected $description = 'Get daily electricity details for specific tenants by name';

    public function handle()
    {
        $names = $this->argument('names');
        $this->info("Searching for tenants: " . implode(', ', $names));

        $start = now()->subMonths(3)->startOfMonth();
        $end = now()->endOfDay();

        $this->info("Period: {$start->toDateString()} to {$end->toDateString()}");

        foreach ($names as $name) {
            $tenants = Tenant::where('name', 'LIKE', "%{$name}%")->get();

            if ($tenants->isEmpty()) {
                $this->error("No tenant found matching '{$name}'");
                continue;
            }

            foreach ($tenants as $tenant) {
                $this->comment("Results for: {$tenant->name} (ID: {$tenant->id})");

                $records = TenantsElectricity::where('tenant_id', $tenant->id)
                    ->where(function ($q) use ($start, $end) {
                        $q->whereBetween('billing_date', [$start, $end])
                            ->orWhereBetween('created_at', [$start, $end]);
                    })
                    ->orderBy('created_at')
                    ->get();

                if ($records->isEmpty()) {
                    $this->line("  No electricity records found for this period.");
                } else {
                    foreach ($records as $record) {
                        $date = $record->billing_date ?? $record->created_at->toDateString();
                        $this->line("  - Date: {$date} | Units: {$record->unit_consumed} | Bill: {$record->bill} | Created At: {$record->created_at}");
                    }
                    $this->line("  Total Units: " . $records->sum('unit_consumed'));
                }
                $this->line("------------------------------------------------");
            }
        }
    }
}
