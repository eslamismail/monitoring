<?php

namespace App\Factories;

use App\Contracts\MetricCollectorInterface;
use App\Contracts\SnmpClientInterface;
use App\Models\Device;
use App\Services\Collectors\CpuCollector;
use App\Services\Collectors\DiskCollector;
use App\Services\Collectors\GpuCollector;
use App\Services\Collectors\MemoryCollector;
use App\Services\Collectors\NetworkCollector;
use App\Services\Collectors\UptimeCollector;

/**
 * Factory for creating metric collectors.
 *
 * Centralizes collector instantiation and decides which collectors
 * are applicable for a given device. Adding a new metric type only
 * requires creating a new collector class and registering it here.
 */
class MetricCollectorFactory
{
    public function __construct(
        private SnmpClientInterface $snmpClient,
    ) {
    }

    /**
     * Create all metric collectors applicable to the given device.
     *
     * @return MetricCollectorInterface[]
     */
    public function createForDevice(Device $device): array
    {
        $collectors = $this->getAllCollectors();

        return array_filter($collectors, fn(MetricCollectorInterface $c) => $c->supports($device));
    }

    /**
     * Create a specific collector by metric type.
     */
    public function create(string $type): MetricCollectorInterface
    {
        return match ($type) {
            'cpu' => new CpuCollector($this->snmpClient),
            'memory' => new MemoryCollector($this->snmpClient),
            'disk' => new DiskCollector($this->snmpClient),
            'network' => new NetworkCollector($this->snmpClient),
            'uptime' => new UptimeCollector($this->snmpClient),
            'gpu' => new GpuCollector($this->snmpClient),
            default => throw new \InvalidArgumentException("Unknown metric type: {$type}"),
        };
    }

    /**
     * Get all registered collector instances.
     *
     * To add a new metric type, create a collector class implementing
     * MetricCollectorInterface and add it to this array.
     *
     * @return MetricCollectorInterface[]
     */
    private function getAllCollectors(): array
    {
        return [
            new CpuCollector($this->snmpClient),
            new MemoryCollector($this->snmpClient),
            new DiskCollector($this->snmpClient),
            new NetworkCollector($this->snmpClient),
            new UptimeCollector($this->snmpClient),
            new GpuCollector($this->snmpClient),
        ];
    }
}
