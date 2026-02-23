<?php

namespace App\Services\Collectors;

use App\Contracts\MetricCollectorInterface;
use App\Contracts\SnmpClientInterface;
use App\Models\Device;
use App\Models\Metric;
use Exception;
use Illuminate\Support\Facades\Log;

/**
 * Collects system uptime via SNMP (sysUpTime OID).
 *
 * Handles both the standard D:H:M:S.ss timetick format and
 * raw hundredths-of-seconds values.
 */
class UptimeCollector implements MetricCollectorInterface
{
    public function __construct(
        private SnmpClientInterface $snmpClient,
    ) {
    }

    public function getType(): string
    {
        return Metric::TYPE_UPTIME;
    }

    public function supports(Device $device): bool
    {
        return true;
    }

    public function collect(Device $device): ?array
    {
        try {
            $uptime = $this->snmpClient->get($device, Metric::STANDARD_OIDS['sysUpTime']);

            // Parse uptime format "D:H:M:S.subsec" (e.g., "0:21:48:21.04")
            if (is_string($uptime) && preg_match('/^(\d+):(\d+):(\d+):(\d+)\.(\d+)$/', $uptime, $matches)) {
                $totalHundredths = ((int) $matches[1] * 86400 * 100) +
                    ((int) $matches[2] * 3600 * 100) +
                    ((int) $matches[3] * 60 * 100) +
                    ((int) $matches[4] * 100) +
                    (int) $matches[5];

                return [
                    'value' => (int) ($totalHundredths / 100),
                    'unit' => 'seconds',
                ];
            }

            if (!is_numeric($uptime)) {
                Log::warning('Failed to get uptime: value is not numeric', [
                    'device_id' => $device->id,
                    'value' => $uptime,
                ]);
                return null;
            }

            // SNMP returns uptime in hundredths of seconds
            return [
                'value' => (int) ($uptime / 100),
                'unit' => 'seconds',
            ];
        } catch (Exception $e) {
            Log::warning('Failed to get uptime', [
                'device_id' => $device->id,
                'error' => $e->getMessage(),
            ]);
            return null;
        }
    }
}
