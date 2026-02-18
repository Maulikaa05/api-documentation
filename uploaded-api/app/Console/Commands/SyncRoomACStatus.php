<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class SyncRoomACStatus extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'rooms:sync-ac-status';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Sync the is_ac column in rooms table based on room type features (feature ID 11)';

    /**
     * Execute the console command.
     */
    public function handle()
    {
        $this->info('Starting to sync room AC status...');

        // Reset all rooms to non-AC first
        DB::table('rooms')->update(['is_ac' => false]);

        // Update rooms to AC if their room type has feature ID 11
        $updatedCount = DB::statement("
            UPDATE rooms
            SET is_ac = true
            WHERE room_type_id IN (
                SELECT DISTINCT rtf.room_type_id
                FROM room_type_features rtf
                WHERE rtf.room_feature_id = 11
            )
        ");

        // Get count of AC rooms
        $acRoomsCount = DB::table('rooms')->where('is_ac', true)->count();
        $nonAcRoomsCount = DB::table('rooms')->where('is_ac', false)->count();

        $this->info("Room AC status sync completed!");
        $this->info("AC rooms: {$acRoomsCount}");
        $this->info("Non-AC rooms: {$nonAcRoomsCount}");

        return Command::SUCCESS;
    }
}
