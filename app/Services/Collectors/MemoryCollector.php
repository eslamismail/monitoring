<?php

namespace App\Services\Collectors;

use App\Contracts\MetricCollectorInterface;
use App\Contracts\SnmpClientInterface;
use App\Models\Device;
use App\Models\Metric;
use Exception;
use Illuminate\Support\Facades\Log;

/**
 * Collects memory usage percentage via SNMP.
 *
 * Strategy: tries UCD-SNMP memTotalReal / memAvailReal first,
 * then falls back to HOST-RESOURCES-MIB hrStorageTable for physical memory.
 */
class MemoryCollector implements MetricCollectorInterface
{
    public function __construct(
        private SnmpClientInterface $snmpClient,
    ) {
    }

    public function getType(): string
    {
        return Metric::TYPE_MEMORY;
    }

    public function supports(Device $device): bool
    {
        return true;
    }

    public function collect(Device $device): ?array
    {
        // Try UCD-SNMP Memory first
        try {
            if (isset(Metric::STANDARD_OIDS['memTotalReal'])) {
                $total = $this->snmpClient->get($device, Metric::STANDARD_OIDS['memTotalReal']); // kB
                $avail = $this->snmpClient->get($device, Metric::STANDARD_OIDS['memAvailReal']); // kB

                if ($total > 0) {
                    $used = $total - $avail;
                    return [
                        'value' => ($used / $total) * 100,
                        'unit' => '%',
                        'metadata' => [
                            'used' => $used * 1024,  // Convert to bytes
                            'total' => $total * 1024,
                        ],
                    ];
                }
            }
        } catch (Exception $e) {
            Log::debug('UCD-SNMP Memory check failed, falling back', [
                'device_id' => $device->id,
                'error' => $e->getMessage(),
            ]);
        }

        // Fallback to HOST-RESOURCES-MIB
        try {
            $storageDescr = $this->snmpClient->walk($device, Metric::STANDARD_OIDS['hrStorageDescr']);
            $storageSize = $this->snmpClient->walk($device, Metric::STANDARD_OIDS['hrStorageSize']);
            $storageUsed = $this->snmpClient->walk($device, Metric::STANDARD_OIDS['hrStorageUsed']);

            foreach ($storageDescr as $index => $descr) {
                if (
                    stripos($descr, 'Physical Memory') !== false ||
                    stripos($descr, 'Real Memory') !== false ||
                    stripos($descr, 'RAM') !== false
                ) {
                    $size = $storageSize[$index] ?? 0;
                    $used = $storageUsed[$index] ?? 0;

                    if ($size > 0) {
                        return [
                            'value' => ($used / $size) * 100,
                            'unit' => '%',
                            'metadata' => [
                                'used' => $used,
                                'total' => $size,
                            ],
                        ];
                    }
                }
            }

            return null;
        } catch (Exception $e) {
            Log::warning('Failed to get memory usage', [
                'device_id' => $device->id,
                'error' => $e->getMessage(),
            ]);
            return null;
        }
    }
}
