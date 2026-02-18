<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use App\Models\User;

class Staff extends Model
{
    protected $fillable = [
        'name',
        'mobile',
        'email',
        'staff_type',
        'status',
        'admin_id',
    ];

    public function admin()
    {
        return $this->belongsTo(User::class, 'admin_id');
    }

    public function user()
    {
        return $this->hasOne(User::class, 'staff_id');
    }
}
