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
        'gpu_oid',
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
        $metrics = $this->metrics()
            ->select('metric_type', 'value', 'unit', 'identifier', 'collected_at', 'metadata')
            ->whereIn('id', function ($query) {
                // For disk, we want latest per identifier
                $query->selectRaw('MAX(id)')
                    ->from('metrics')
                    ->where('device_id', $this->id)
                    ->groupBy('metric_type', 'identifier');
            })
            ->get();

        // Organize by metric type
        $result = [];
        foreach ($metrics as $metric) {
            $metadata = $metric->metadata ?? []; // Casted to array by model

            if ($metric->metric_type === 'disk') {
                if ($metric->identifier) {
                    // If we have a partition, ensures we switch to partition mode
                    // If we previously added a legacy "value", remove it to avoid confusion
                    if (isset($result['disk']['value'])) {
                        unset($result['disk']['value']);
                        unset($result['disk']['unit']);
                        unset($result['disk']['collected_at']);
                        unset($result['disk']['metadata']);
                    }

                    $result['disk'][$metric->identifier] = [
                        'value' => $metric->value,
                        'unit' => $metric->unit,
                        'collected_at' => $metric->collected_at,
                        'metadata' => $metadata,
                    ];
                } else {
                    // Legacy disk metric (no identifier)
                    // Only add if we don't already have partitions
                    $hasPartitions = false;
                    foreach ($result['disk'] ?? [] as $key => $val) {
                        // Check if array has string keys (identifiers) that aren't the standard fields
                        if ($key !== 'value' && $key !== 'unit' && $key !== 'collected_at' && $key !== 'metadata') {
                            $hasPartitions = true;
                            break;
                        }
                    }

                    if (!$hasPartitions) {
                        $result['disk']['value'] = $metric->value;
                        $result['disk']['unit'] = $metric->unit;
                        $result['disk']['collected_at'] = $metric->collected_at;
                        $result['disk']['metadata'] = $metadata;
                    }
                }
            } else {
                $result[$metric->metric_type] = [
                    'value' => $metric->value,
                    'unit' => $metric->unit,
                    'collected_at' => $metric->collected_at,
                    'metadata' => $metadata,
                ];
            }
        }

        return $result;
    }
}
