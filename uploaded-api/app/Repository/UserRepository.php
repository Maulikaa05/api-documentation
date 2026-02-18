<?php

use App\Models\User;

function findUserByMobile($mobnumber):User
{
    return User::where('phone', $mobnumber);
}
