<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use App\Models\TenantBed;
use App\Models\Room;
use App\Models\TenantsElectricity;

class DebugRoomTenants extends Command
{
    protected $signature = 'debug:room-tenants {room_id}';
    protected $description = 'List tenants in a room and their electricity usage';

    public function handle()
    {
        $roomId = $this->argument('room_id');
        $room = Room::find($roomId);

        if (!$room) {
            $this->error("Room not found");
            return 1;
        }

        $this->info("Room: {$room->name} (ID: {$roomId})");

        // Find tenants currently in this room (or history)
        // We can look at TenantBed
        $tenantBeds = TenantBed::where('room_id', $roomId)->with('tenant')->get();

        $this->info("Found " . $tenantBeds->count() . " tenant connections in TenantBed.");

        foreach ($tenantBeds as $tb) {
            $tenant = $tb->tenant;
            $this->info("Tenant: " . ($tenant->name ?? 'Unknown') . " (ID: {$tb->tenant_id})");
            $this->info("  Move In: " . $tb->move_in_date);
            $this->info("  Move Out: " . ($tb->move_out_date ?? 'Active'));

            // Get Electricity for this tenant
            $usage = TenantsElectricity::where('tenant_id', $tb->tenant_id)->get();
            $total = $usage->sum('unit_consumed');

            $this->line("  Total Units Consumed (All time): {$total}");
            foreach ($usage as $u) {
                $this->line("    - ID: {$u->id} | Units: {$u->unit_consumed} | Date: {$u->created_at}");
            }
            $this->line("----------------");
        }

        return 0;
    }
}
