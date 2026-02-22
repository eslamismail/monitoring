<?php

namespace App\Services\Collectors;

use App\Contracts\MetricCollectorInterface;
use App\Contracts\SnmpClientInterface;
use App\Models\Device;
use App\Models\Metric;
use Exception;
use Illuminate\Support\Facades\Log;

/**
 * Collects GPU usage percentage via a custom SNMP OID.
 *
 * Only applicable to devices that have a configured gpu_oid.
 */
class GpuCollector implements MetricCollectorInterface
{
    public function __construct(
        private SnmpClientInterface $snmpClient,
    ) {
    }

    public function getType(): string
    {
        return Metric::TYPE_GPU;
    }

    /**
     * GPU collection only makes sense if the device has a configured OID.
     */
    public function supports(Device $device): bool
    {
        return !empty($device->gpu_oid);
    }

    public function collect(Device $device): ?array
    {
        try {
            $value = $this->snmpClient->get($device, $device->gpu_oid);

            return $value !== null
                ? ['value' => (float) $value, 'unit' => '%']
                : null;
        } catch (Exception $e) {
            Log::debug('Failed to get GPU usage', [
                'device_id' => $device->id,
                'error' => $e->getMessage(),
            ]);
            return null;
        }
    }
}
