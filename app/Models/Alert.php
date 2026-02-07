<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Alert extends Model
{
    use HasFactory;

    const OPERATOR_GT = 'gt';
    const OPERATOR_LT = 'lt';
    const OPERATOR_GTE = 'gte';
    const OPERATOR_LTE = 'lte';
    const OPERATOR_EQ = 'eq';

    const SEVERITY_INFO = 'info';
    const SEVERITY_WARNING = 'warning';
    const SEVERITY_CRITICAL = 'critical';

    protected $fillable = [
        'device_id',
        'name',
        'metric_type',
        'identifier',
        'operator',
        'threshold',
        'severity',
        'duration',
        'is_active',
    ];

    protected $casts = [
        'threshold' => 'decimal:4',
        'duration' => 'integer',
        'is_active' => 'boolean',
    ];

    public function device(): BelongsTo
    {
        return $this->belongsTo(Device::class);
    }

    public function incidents(): HasMany
    {
        return $this->hasMany(Incident::class);
    }

    // Check if a value triggers this alert
    public function evaluate(float $value): bool
    {
        return match ($this->operator) {
            self::OPERATOR_GT => $value > $this->threshold,
            self::OPERATOR_GTE => $value >= $this->threshold,
            self::OPERATOR_LT => $value < $this->threshold,
            self::OPERATOR_LTE => $value <= $this->threshold,
            self::OPERATOR_EQ => $value == $this->threshold,
            default => false,
        };
    }

    // Get human-readable condition
    public function getConditionAttribute(): string
    {
        $operator = match ($this->operator) {
            self::OPERATOR_GT => '>',
            self::OPERATOR_GTE => '>=',
            self::OPERATOR_LT => '<',
            self::OPERATOR_LTE => '<=',
            self::OPERATOR_EQ => '=',
            default => '?',
        };

        return "{$this->metric_type} {$operator} {$this->threshold}";
    }

    public function severityColor(): string
    {
        return match ($this->severity) {
            self::SEVERITY_CRITICAL => 'error',
            self::SEVERITY_WARNING => 'warning',
            self::SEVERITY_INFO => 'info',
            default => 'grey',
        };
    }
}
