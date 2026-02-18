<?php

namespace App\Http\Controllers;

use App\Models\Electricity;
use App\Models\Property;
use App\Models\Room;
use App\Models\TenantBed;
use App\Models\TenantsElectricity;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ElectricityController extends Controller
{
    const PER_UNIT_AMOUNT = 15;

    public function store(Request $request, $uuid, $roomId)
    {
        $property = Property::where('uuid', $uuid)->firstOrFail();
        $room = Room::where('id', $roomId)->firstOrFail();

        $validated = $request->validate([
            'prev_meter_reading' => 'required|numeric|min:0',
            'meter_reading' => 'required|numeric|min:0',
        ]);

        $prev_meter_reading = (int) $validated['prev_meter_reading'];
        $curr_meter_reading = (int) $validated['meter_reading'];

        $unit_consumed = $curr_meter_reading - $prev_meter_reading;
        $unit_consumed_charge = $unit_consumed * self::PER_UNIT_AMOUNT;


        $date = Carbon::now()->toDateString();
        $electricity = Electricity::where('property_id', $property->id)->where('room_id', $room->id)
            ->whereRaw('DATE(created_at) = ?', [$date])->latest()->first();

        if (isset($electricity)) {
            $electricity->prev_meter_reading = $prev_meter_reading;
            $electricity->meter_reading = $curr_meter_reading;
            $electricity->unit_consumed = $unit_consumed;
            $electricity->unit_consumed_charge = $unit_consumed_charge;

            $electricity->save();

            $tenants_count = TenantsElectricity::where('electricity_id', $electricity->id)->whereRaw('DATE(created_at) = ?', [$date])->count();

            $split_consumed = $unit_consumed / $tenants_count;
            $split_consumed_charge = $split_consumed * self::PER_UNIT_AMOUNT;

            TenantsElectricity::where('electricity_id', $electricity->id)->whereRaw('DATE(created_at) = ?', [$date])
                ->update(['unit_consumed' => $split_consumed, 'bill' => $split_consumed_charge]);

        } else {
            $electricity = Electricity::create([
                'property_id' => $property->id,
                'room_id' => $room->id,
                'prev_meter_reading' => $prev_meter_reading,
                'meter_reading' => $curr_meter_reading,
                'unit_consumed' => $unit_consumed,
                'unit_consumed_charge' => $unit_consumed_charge
            ]);

            $tenants = TenantBed::where('property_id', $property->id)
                ->where('room_id', $room->id)
                ->whereNull('move_out_date')
                ->pluck('tenant_id')
                ->unique();

            $split_consumed = $unit_consumed / count($tenants);
            $split_consumed_charge = $split_consumed * self::PER_UNIT_AMOUNT;

            $tenants->each(function (int $tentant) use ($electricity, $split_consumed, $split_consumed_charge) {
                TenantsElectricity::create(['electricity_id' => $electricity->id, 'tenant_id' => $tentant, 'unit_conumed' => $split_consumed, 'bill' => $split_consumed_charge]);
            });
        }


        return response()->json([
            'room_id' => $room->id,
            'electricity_id' => $electricity->id,
            'prev_meter_reading' => $prev_meter_reading,
            'curr_meter_reading' => $curr_meter_reading,
            'unit_consumed' => $unit_consumed,
            'unit_consumed_charge' => $unit_consumed_charge,
            'split_consumed' => $split_consumed
        ], 201);
    }

    public function list($uuid, $roomId)
    {
        $property = Property::where('uuid', $uuid)->firstOrFail();
        $room = Room::where('id', $roomId)->firstOrFail();

        $electricity = Electricity::where('property_id', $property->id)->where('room_id', $room->id)
            ->select(
                'room_id as id',
                'prev_meter_reading as previousReading',
                'meter_reading as reading',
                'unit_consumed as units',
                'unit_consumed_charge as amount',
                DB::raw('DATE(created_at) as date')
            )
            ->get();

        return response()->json($electricity, 200);

    }

    public function getTenantElectricity(Request $request, $tenantId)
    {
        $startDate = $request->input('start_date');
        $endDate = $request->input('end_date');

        if ($startDate && $endDate) {
            $start = Carbon::parse($startDate)->startOfDay();
            $end = Carbon::parse($endDate)->endOfDay();
        } else {
            // Default to current month if no dates provided
            $start = Carbon::now()->startOfMonth();
            $end = Carbon::now()->endOfMonth();
        }

        $tenantElectricity = TenantsElectricity::where('tenant_id', $tenantId)
            ->whereHas('dailyReading')
            ->with('dailyReading')
            ->whereBetween('billing_date', [$start->toDateString(), $end->toDateString()])
            ->get()
            ->map(function ($item) {
                return [
                    'id' => $item->id,
                    'reading_date' => $item->dailyReading->reading_date,
                    'previous_reading' => $item->dailyReading->previous_reading,
                    'current_reading' => $item->dailyReading->current_reading,
                    'units_consumed' => $item->unit_consumed,
                    'cost_per_unit' => self::PER_UNIT_AMOUNT,
                    'total_cost' => $item->bill
                ];
            })
            ->values();

        return response()->json($tenantElectricity);
    }
}
