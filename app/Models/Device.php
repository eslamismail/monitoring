<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Casts\Attribute;

class Device extends Model
{
    use HasFactory;

    const STATUS_ONLINE = 'online';
    const STATUS_OFFLINE = 'offline';
    const STATUS_WARNING = 'warning';
    const STATUS_CRITICAL = 'critical';
    const STATUS_UNKNOWN = 'unknown';

    const SNMP_V1 = 1;
    const SNMP_V2C = 2;
    const SNMP_V3 = 3;

    protected $fillable = [
        'name',
        'hostname',
        'ip_address',
        'snmp_version',
        'snmp_community',
        'snmp_username',
        'snmp_auth_protocol',
        'snmp_auth_password',
        'snmp_priv_protocol',
        'snmp_priv_password',
        'snmp_security_level',
        'snmp_port',
        'snmp_timeout',
        'snmp_retries',
        'polling_interval',
        'status',
        'tags',
        'notes',
        'sys_name',
        'sys_descr',
        'sys_location',
        'sys_contact',
        'last_polled_at',
        'last_successful_poll_at',
        'user_id',
        'device_group_id',
    ];

    protected $casts = [
        'tags' => 'array',
        'last_polled_at' => 'datetime',
        'last_successful_poll_at' => 'datetime',
        'snmp_version' => 'integer',
        'snmp_port' => 'integer',
        'snmp_timeout' => 'integer',
        'snmp_retries' => 'integer',
        'polling_interval' => 'integer',
    ];

    protected $hidden = [
        'snmp_community',
        'snmp_auth_password',
        'snmp_priv_password',
    ];

    // Relationships
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function group(): BelongsTo
    {
        return $this->belongsTo(DeviceGroup::class, 'device_group_id');
    }

    public function metrics(): HasMany
    {
        return $this->hasMany(Metric::class);
    }

    public function alerts(): HasMany
    {
        return $this->hasMany(Alert::class);
    }

    public function incidents(): HasMany
    {
        return $this->hasMany(Incident::class);
    }

    public function customOids(): HasMany
    {
        return $this->hasMany(CustomOid::class);
    }

    // Scopes
    public function scopeOnline($query)
    {
        return $query->where('status', self::STATUS_ONLINE);
    }

    public function scopeOffline($query)
    {
        return $query->where('status', self::STATUS_OFFLINE);
    }

    public function scopeHasIssues($query)
    {
        return $query->whereIn('status', [self::STATUS_WARNING, self::STATUS_CRITICAL, self::STATUS_OFFLINE]);
    }

    // Accessors
    public function isOnline(): bool
    {
        return $this->status === self::STATUS_ONLINE;
    }

    public function isV3(): bool
    {
        return $this->snmp_version === self::SNMP_V3;
    }

    public function statusColor(): Attribute
    {
        return Attribute::make(
            get: fn() => match ($this->status) {
                self::STATUS_ONLINE => 'success',
                self::STATUS_WARNING => 'warning',
                self::STATUS_CRITICAL => 'error',
                self::STATUS_OFFLINE => 'grey',
                default => 'grey',
            }
        );
    }

    // Get latest metrics
    public function getLatestMetrics(): array
    {
        return $this->metrics()
            ->select('metric_type', 'value', 'unit', 'collected_at')
            ->whereIn('id', function ($query) {
                $query->selectRaw('MAX(id)')
                    ->from('metrics')
                    ->where('device_id', $this->id)
                    ->groupBy('metric_type');
            })
            ->get()
            ->keyBy('metric_type')
            ->toArray();
    }
}
