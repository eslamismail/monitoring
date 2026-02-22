<?php

namespace App\Services\Collectors;

use App\Contracts\MetricCollectorInterface;
use App\Contracts\SnmpClientInterface;
use App\Models\Device;
use App\Models\Metric;
use Exception;
use Illuminate\Support\Facades\Log;

/**
 * Collects CPU usage percentage via SNMP.
 *
 * Strategy: tries HOST-RESOURCES-MIB (hrProcessorLoad) first for accurate
 * per-core percentages, then falls back to UCD-SNMP load average.
 */
class CpuCollector implements MetricCollectorInterface
{
    public function __construct(
        private SnmpClientInterface $snmpClient,
    ) {
    }

    public function getType(): string
    {
        return Metric::TYPE_CPU;
    }

    public function supports(Device $device): bool
    {
        return true; // All SNMP devices should expose CPU data
    }

    public function collect(Device $device): ?array
    {
        // Try HOST-RESOURCES-MIB first (accurate % usage for both Windows & Linux)
        try {
            $cpuLoads = $this->snmpClient->walk($device, Metric::STANDARD_OIDS['hrProcessorLoad']);

            if (!empty($cpuLoads)) {
                return [
                    'value' => array_sum($cpuLoads) / count($cpuLoads),
                    'unit' => '%',
                ];
            }
        } catch (Exception $e) {
            Log::warning('HOST-RESOURCES-MIB CPU check failed, falling back', [
                'device_id' => $device->id,
                'error' => $e->getMessage(),
            ]);
        }

        // Fallback to UCD-SNMP Load Average
        try {
            if (isset(Metric::STANDARD_OIDS['laLoadInt'])) {
                $loadInt = $this->snmpClient->get($device, Metric::STANDARD_OIDS['laLoadInt']);
                if ($loadInt !== null) {
                    return [
                        'value' => (float) $loadInt,
                        'unit' => '%',
                    ];
                }
            }
        } catch (Exception $e) {
            Log::debug('UCD-SNMP CPU check failed', [
                'device_id' => $device->id,
                'error' => $e->getMessage(),
            ]);
        }

        return null;
    }
}
