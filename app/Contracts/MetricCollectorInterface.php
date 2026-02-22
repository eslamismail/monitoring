<?php

namespace App\Contracts;

use App\Models\Device;

/**
 * Interface for individual metric collectors.
 *
 * Each implementation collects a single type of metric (CPU, Memory, etc.)
 * from a device. Used by MetricCollectorFactory to assemble the right set
 * of collectors for each device.
 */
interface MetricCollectorInterface
{
    /**
     * Collect metric data from the device.
     *
     * @return array|null Metric data array with keys: value, unit, identifier?, metadata?
     *                    Returns null if the metric could not be collected.
     */
    public function collect(Device $device): ?array;

    /**
     * Check whether this collector can operate on the given device.
     *
     * @return bool True if the device supports this metric type.
     */
    public function supports(Device $device): bool;

    /**
     * Get the metric type constant (e.g., Metric::TYPE_CPU).
     */
    public function getType(): string;
}
