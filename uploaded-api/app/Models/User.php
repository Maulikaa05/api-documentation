<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use PHPOpenSourceSaver\JWTAuth\Contracts\JWTSubject;

class User extends Authenticatable implements JWTSubject
{
    /** @use HasFactory<\Database\Factories\UserFactory> */
    use HasFactory, Notifiable;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'name',
        'email',
        'password',
        'mobile',
        'role',
        'tenant_id',
        'staff_id',
        'is_terms_accepted',
        'terms_accepted_at',
        'last_login_at',
    ];

    /**
     * The attributes that should be hidden for serialization.
     *
     * @var list<string>
     */
    protected $hidden = [
        'password',
        'remember_token',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'is_terms_accepted' => 'boolean',
            'terms_accepted_at' => 'datetime',
            'last_login_at' => 'datetime',
        ];
    }

    public function staffMember()
    {
        return $this->belongsTo(Staff::class, 'staff_id');
    }

    public function staff()
    {
        return $this->hasMany(Staff::class, 'admin_id');
    }

    /**
     * Get the identifier that will be stored in the JWT token.
     *
     * @return mixed
     */
    public function getJWTIdentifier()
    {
        return $this->getKey();
    }

    /**
     * Return a key-value array, containing any custom claims to be added to the JWT token.
     *
     * @return array
     */
    public function getJWTCustomClaims()
    {
        return [];
    }

    // Getters & Setters

    public function getNameAttribute($value)
    {
        return ucfirst($value); // Capitalizes the first letter of the name
    }

    public function setNameAttribute($value)
    {
        $this->attributes['name'] = strtolower($value); // Stores name in lowercase
    }

    public function getEmailAttribute($value)
    {
        return strtolower($value); // Ensures email is always lowercase
    }

    public function setEmailAttribute($value)
    {
        $this->attributes['email'] = strtolower($value); // Stores email in lowercase
    }

    public function setPasswordAttribute($value)
    {
        if (!empty($value)) {
            $this->attributes['password'] = bcrypt($value); // Hashes the password before storing
        }
    }

    public function getMobileAttribute($value)
    {
        return "+91 " . $value; // Example: Formats the mobile number with a country code
    }

    public function setMobileAttribute($value)
    {
        $this->attributes['mobile'] = preg_replace('/\D/', '', $value); // Removes non-numeric characters
    }

    public function properties(): BelongsToMany
    {
        return $this->belongsToMany(Property::class, 'accesses', 'user_id', 'property_id');
    }

    public function tenant()
    {
        return $this->belongsTo(Tenant::class);
    }
}
