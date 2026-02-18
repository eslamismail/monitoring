<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Metric extends Model
{
    use HasFactory;

    public $timestamps = false;

    const TYPE_CPU = 'cpu';
    const TYPE_MEMORY = 'memory';
    const TYPE_DISK = 'disk';
    const TYPE_NETWORK_IN = 'network_in';
    const TYPE_NETWORK_OUT = 'network_out';
    const TYPE_UPTIME = 'uptime';
    const TYPE_GPU = 'gpu';
    const TYPE_CUSTOM = 'custom';

    // Standard OIDs for common metrics
    const STANDARD_OIDS = [
        'sysUpTime' => '.1.3.6.1.2.1.1.3.0',
        'sysDescr' => '.1.3.6.1.2.1.1.1.0',
        'sysName' => '.1.3.6.1.2.1.1.5.0',
        'sysLocation' => '.1.3.6.1.2.1.1.6.0',
        'sysContact' => '.1.3.6.1.2.1.1.4.0',

        // CPU (UCD-SNMP-MIB - better for Linux)
        // 'ssCpuUser' => '.1.3.6.1.4.1.2021.11.9.0',
        // 'ssCpuSystem' => '.1.3.6.1.4.1.2021.11.10.0',
        // 'ssCpuIdle' => '.1.3.6.1.4.1.2021.11.11.0',
        // Use Load Average as a proxy for CPU Load if hrProcessorLoad is missing
        'laLoadInt' => '.1.3.6.1.4.1.2021.10.1.5.1', // 1-min load * 100

        // Memory (UCD-SNMP-MIB)
        'memTotalReal' => '.1.3.6.1.4.1.2021.4.5.0',
        'memAvailReal' => '.1.3.6.1.4.1.2021.4.6.0',
        'memTotalSwap' => '.1.3.6.1.4.1.2021.4.3.0',
        'memAvailSwap' => '.1.3.6.1.4.1.2021.4.4.0',

        // Disk (UCD-SNMP-MIB)
        'dskPath' => '.1.3.6.1.4.1.2021.9.1.2',
        'dskDevice' => '.1.3.6.1.4.1.2021.9.1.3',
        'dskTotal' => '.1.3.6.1.4.1.2021.9.1.6',
        'dskUsed' => '.1.3.6.1.4.1.2021.9.1.8',
        'dskPercent' => '.1.3.6.1.4.1.2021.9.1.9',

        // HOST-RESOURCES-MIB (Fallback / Original)
        'hrProcessorLoad' => '.1.3.6.1.2.1.25.3.3.1.2',
        'hrStorageDescr' => '.1.3.6.1.2.1.25.2.3.1.3',
        'hrStorageSize' => '.1.3.6.1.2.1.25.2.3.1.5',
        'hrStorageUsed' => '.1.3.6.1.2.1.25.2.3.1.6',
        'hrMemorySize' => '.1.3.6.1.2.1.25.2.2.0',

        // HOST-RESOURCES-MIB (Processes)
        'hrSWRunIndex' => '.1.3.6.1.2.1.25.4.2.1.1',
        'hrSWRunName' => '.1.3.6.1.2.1.25.4.2.1.2',
        'hrSWRunType' => '.1.3.6.1.2.1.25.4.2.1.6',
        'hrSWRunStatus' => '.1.3.6.1.2.1.25.4.2.1.7',
        'hrSWRunPerfCPU' => '.1.3.6.1.2.1.25.5.1.1.1',
        'hrSWRunPerfMem' => '.1.3.6.1.2.1.25.5.1.1.2',

        // IF-MIB (Network)
        'ifDescr' => '.1.3.6.1.2.1.2.2.1.2',
        'ifInOctets' => '.1.3.6.1.2.1.2.2.1.10',
        'ifOutOctets' => '.1.3.6.1.2.1.2.2.1.16',
        'ifSpeed' => '.1.3.6.1.2.1.2.2.1.5',
        'ifOperStatus' => '.1.3.6.1.2.1.2.2.1.8',
    ];

    protected $fillable = [
        'device_id',
        'metric_type',
        'oid',
        'identifier',
        'value',
        'unit',
        'metadata',
        'collected_at',
    ];

    protected $casts = [
        'value' => 'decimal:4',
        'metadata' => 'array',
        'collected_at' => 'datetime',
    ];

    public function device(): BelongsTo
    {
        return $this->belongsTo(Device::class);
    }

    // Format value based on type
    public function formattedValue(): string
    {
        return match ($this->metric_type) {
            self::TYPE_CPU, self::TYPE_MEMORY, self::TYPE_DISK, self::TYPE_GPU => number_format((float) ($this->value ?? 0), 1) . '%',
            self::TYPE_NETWORK_IN, self::TYPE_NETWORK_OUT => $this->formatBytes($this->value) . '/s',
            self::TYPE_UPTIME => $this->formatUptime($this->value),
            default => number_format((float) ($this->value ?? 0), 2) . ($this->unit ? " {$this->unit}" : ''),
        };
    }

    private function formatBytes($bytes): string
    {
        $units = ['B', 'KB', 'MB', 'GB', 'TB'];
        $i = 0;
        while ($bytes >= 1024 && $i < count($units) - 1) {
            $bytes /= 1024;
            $i++;
        }
        return number_format($bytes, 2) . ' ' . $units[$i];
    }

    private function formatUptime($seconds): string
    {
        $days = floor($seconds / 86400);
        $hours = floor(($seconds % 86400) / 3600);
        $minutes = floor(($seconds % 3600) / 60);

        if ($days > 0) {
            return "{$days}d {$hours}h {$minutes}m";
        } elseif ($hours > 0) {
            return "{$hours}h {$minutes}m";
        }
        return "{$minutes}m";
    }
}
