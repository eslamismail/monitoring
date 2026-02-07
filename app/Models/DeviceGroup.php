<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class DeviceGroup extends Model
{
    use HasFactory;

    protected $fillable = [
        'name',
        'description',
        'color',
    ];

    public function devices(): HasMany
    {
        return $this->hasMany(Device::class);
    }

    public function getDeviceCountAttribute(): int
    {
        return $this->devices()->count();
    }

    public function getOnlineCountAttribute(): int
    {
        return $this->devices()->where('status', 'online')->count();
    }
}
