<?php

namespace App\Observers;

use App\Models\RoomType;
use Illuminate\Support\Facades\DB;

class RoomTypeObserver
{
    /**
     * Handle the RoomType "updated" event.
     */
    public function updated(RoomType $roomType): void
    {
        // Sync AC status for all rooms with this room type
        $this->syncACStatusForRoomType($roomType);
    }

    /**
     * Handle the RoomType "deleted" event.
     */
    public function deleted(RoomType $roomType): void
    {
        // Sync AC status for all rooms with this room type
        $this->syncACStatusForRoomType($roomType);
    }

    /**
     * Sync AC status for rooms with the given room type
     */
    private function syncACStatusForRoomType(RoomType $roomType): void
    {
        // Check if this room type has AC feature (ID 11)
        $hasAC = DB::table('room_type_features')
            ->where('room_type_id', $roomType->id)
            ->where('room_feature_id', 11)
            ->exists();

        // Update all rooms with this room type
        DB::table('rooms')
            ->where('room_type_id', $roomType->id)
            ->update(['is_ac' => $hasAC]);
    }
}
