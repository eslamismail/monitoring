<?php

namespace App\Services\Collectors;

use App\Contracts\MetricCollectorInterface;
use App\Contracts\SnmpClientInterface;
use App\Models\Device;
use App\Models\Metric;
use Exception;
use Illuminate\Support\Facades\Log;

/**
 * Collects network interface statistics via SNMP.
 *
 * Returns multiple results (one per interface) via collectAll().
 * The collect() method returns the first interface as a convenience.
 */
class NetworkCollector implements MetricCollectorInterface
{
    public function __construct(
        private SnmpClientInterface $snmpClient,
    ) {
    }

    public function getType(): string
    {
        return Metric::TYPE_NETWORK_IN; // Primary type; network also creates TYPE_NETWORK_OUT
    }

    public function supports(Device $device): bool
    {
        return true;
    }

    public function collect(Device $device): ?array
    {
        $interfaces = $this->collectAll($device);

        return !empty($interfaces) ? $interfaces[0] : null;
    }

    /**
     * Collect all network interface metrics.
     *
     * @return array[] Each entry has: in_octets, out_octets, name, status
     */
    public function collectAll(Device $device): array
    {
        try {
            $ifDescr = $this->snmpClient->walk($device, Metric::STANDARD_OIDS['ifDescr']);
            $ifInOctets = $this->snmpClient->walk($device, Metric::STANDARD_OIDS['ifInOctets']);
            $ifOutOctets = $this->snmpClient->walk($device, Metric::STANDARD_OIDS['ifOutOctets']);
            $ifOperStatus = $this->snmpClient->walk($device, Metric::STANDARD_OIDS['ifOperStatus']);

            $interfaces = [];
            foreach ($ifDescr as $index => $descr) {
                $interfaces[] = [
                    'name' => $descr,
                    'in_octets' => $ifInOctets[$index] ?? 0,
                    'out_octets' => $ifOutOctets[$index] ?? 0,
                    'status' => ($ifOperStatus[$index] ?? 2) == 1 ? 'up' : 'down',
                ];
            }

            return $interfaces;
        } catch (Exception $e) {
            Log::warning('Failed to get network stats', [
                'device_id' => $device->id,
                'error' => $e->getMessage(),
            ]);
            return [];
        }
    }
}
