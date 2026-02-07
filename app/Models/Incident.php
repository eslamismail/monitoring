<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Incident extends Model
{
    use HasFactory;

    const STATUS_OPEN = 'open';
    const STATUS_ACKNOWLEDGED = 'acknowledged';
    const STATUS_RESOLVED = 'resolved';

    protected $fillable = [
        'alert_id',
        'device_id',
        'status',
        'severity',
        'message',
        'triggered_value',
        'triggered_at',
        'acknowledged_at',
        'resolved_at',
        'acknowledged_by',
        'notes',
    ];

    protected $casts = [
        'triggered_value' => 'decimal:4',
        'triggered_at' => 'datetime',
        'acknowledged_at' => 'datetime',
        'resolved_at' => 'datetime',
    ];

    public function alert(): BelongsTo
    {
        return $this->belongsTo(Alert::class);
    }

    public function device(): BelongsTo
    {
        return $this->belongsTo(Device::class);
    }

    public function acknowledgedByUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'acknowledged_by');
    }

    // Scopes
    public function scopeOpen($query)
    {
        return $query->where('status', self::STATUS_OPEN);
    }

    public function scopeActive($query)
    {
        return $query->whereIn('status', [self::STATUS_OPEN, self::STATUS_ACKNOWLEDGED]);
    }

    // Actions
    public function acknowledge(User $user): void
    {
        $this->update([
            'status' => self::STATUS_ACKNOWLEDGED,
            'acknowledged_at' => now(),
            'acknowledged_by' => $user->id,
        ]);
    }

    public function resolve(): void
    {
        $this->update([
            'status' => self::STATUS_RESOLVED,
            'resolved_at' => now(),
        ]);
    }

    // Computed attributes
    public function getDurationAttribute(): ?int
    {
        if (!$this->triggered_at) {
            return null;
        }

        $end = $this->resolved_at ?? now();
        return $this->triggered_at->diffInSeconds($end);
    }

    public function getFormattedDurationAttribute(): string
    {
        $seconds = $this->duration;
        if (!$seconds) {
            return '-';
        }

        $hours = floor($seconds / 3600);
        $minutes = floor(($seconds % 3600) / 60);

        if ($hours > 0) {
            return "{$hours}h {$minutes}m";
        }
        return "{$minutes}m";
    }

    public function statusColor(): string
    {
        return match ($this->status) {
            self::STATUS_OPEN => 'error',
            self::STATUS_ACKNOWLEDGED => 'warning',
            self::STATUS_RESOLVED => 'success',
            default => 'grey',
        };
    }
}
