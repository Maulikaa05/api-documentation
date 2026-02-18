<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class PropertyResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'uuid' => $this->uuid,
            'name' => ucfirst($this->name),
            'address' => $this->address,
            'branch' => $this->branch,
            'created_at' => $this->created_at->toDateTimeString(),
            'updated_at' => $this->updated_at->toDateTimeString(),
            'property_details' => new PropertyDetailResource($this->whenLoaded('propertyDetails')),

            // Room types with room options and features in the same resource
            'room_types' => $this->whenLoaded('roomTypes', function () {
                return $this->roomTypes->map(function ($roomType) {
                    return [
                        'id' => $roomType->id,
                        'name' => ucfirst($roomType->name),
                        'price' => $roomType->price,

                        // Room Options (Single Entry)
                        'room_option' => $roomType->option ? [
                            'id' => $roomType->option->id,
                            'security_deposit' => $roomType->option->security_deposit,
                            'agreement_duration' => $roomType->option->agreement_duration,
                            'lockin_period' => $roomType->option->lockin_period,
                            'notice_period' => $roomType->option->notice_period,
                        ] : null,

                        // Room Features (Multiple Entries)
                        'room_features' => $roomType->features->map(function ($feature) {
                            return [
                                'id' => $feature->id,
                                'name' => ucfirst($feature->name),
                                'description' => $feature->description,
                            ];
                        }),
                    ];
                });
            }),
        ];
    }
}
