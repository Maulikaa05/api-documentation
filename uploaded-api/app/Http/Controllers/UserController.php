<?php

namespace App\Http\Controllers;

use App\Models\Property;
use App\Models\User;
use Illuminate\Http\Request;

class UserController extends Controller
{
    public function CreatePropertyUser(Request $request)
    {
        $user = new User();
        $payload = $request->all();
        $property = new Property();
        $user->setNameAttribute($payload['name']);
        $property->setNameAttribute($payload['propertyName']);
        $user->save();
        $property->save();
    }
}
