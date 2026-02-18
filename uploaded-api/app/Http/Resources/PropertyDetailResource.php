<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class PropertyDetailResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'occupant_gender' => $this->occupant_gender,
            'best_suited' => $this->best_suited,
        ];
    }
}
