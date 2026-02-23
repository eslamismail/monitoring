<?php

namespace App\Services;

use App\Contracts\SnmpClientInterface;
use App\Models\Device;
use App\Models\Metric;
use Exception;
use Illuminate\Support\Facades\Log;
use Ndum\Laravel\Snmp;
use FreeDSx\Snmp\SnmpClient;
use FreeDSx\Snmp\Exception\SnmpRequestException;
use FreeDSx\Snmp\Exception\ConnectionException;

/**
 * SNMP transport service — handles low-level SNMP communication.
 *
 * This class is responsible ONLY for SNMP protocol operations (get, walk,
 * connection management). Metric-specific logic (CPU, Memory, etc.) has been
 * extracted into individual Collector classes under Services\Collectors.
 */
class SnmpService implements SnmpClientInterface
{
    public function __construct(protected Snmp $snmp)
    {
    }

    /**
     * Test SNMP connection to a device
     */
    public function testConnection(Device $device): array
    {
        try {
            $client = $this->getClient($device);
            $oid = Metric::STANDARD_OIDS['sysDescr'];

            // Try to get sysDescr
            $sysDescr = $client->getValue($oid);

            if ($sysDescr === null) {
                return [
                    'success' => false,
                    'message' => 'SNMP connection failed: No response',
                    'suggestion' => $this->getSuggestion($device),
                ];
            }

            return [
                'success' => true,
                'message' => 'Connection successful',
                'sysDescr' => $this->cleanSnmpValue($sysDescr),
            ];
        } catch (\Throwable $e) {
            Log::error('SNMP connection test failed', [
                'device_id' => $device->id,
                'error' => $e->getMessage(),
                'file' => $e->getFile(),
                'line' => $e->getLine(),
            ]);

            return [
                'success' => false,
                'message' => 'Connection error: ' . $e->getMessage(),
                'suggestion' => $this->getSuggestion($device),
            ];
        }
    }

    /**
     * Get system information from device
     */
    public function getSystemInfo(Device $device): array
    {
        $info = [];
        $oids = [
            'sysDescr' => Metric::STANDARD_OIDS['sysDescr'],
            'sysName' => Metric::STANDARD_OIDS['sysName'],
            'sysLocation' => Metric::STANDARD_OIDS['sysLocation'],
            'sysContact' => Metric::STANDARD_OIDS['sysContact'],
            'sysUpTime' => Metric::STANDARD_OIDS['sysUpTime'],
        ];

        foreach ($oids as $name => $oid) {
            try {
                $value = $this->get($device, $oid);
                $info[$name] = $value;
            } catch (Exception $e) {
                $info[$name] = null;
            }
        }

        return $info;
    }

    /**
     * Get a single OID value
     */
    public function get(Device $device, string $oid): mixed
    {
        $client = $this->getClient($device);
        $value = $client->getValue($oid);

        if ($value === null) {
            throw new Exception("SNMP GET returned null for OID: $oid");
        }

        return $this->cleanSnmpValue($value);
    }

    /**
     * Walk an OID tree
     */
    public function walk(Device $device, string $oid): array
    {
        try {
            $client = $this->getClient($device);
            // FreeDSx expects no leading dot for subtree check
            $oid = ltrim($oid, '.');
            $walk = $client->walk($oid);
            $results = [];

            while ($walk->hasOids()) {
                try {
                    $nextOid = $walk->next();
                    $value = $nextOid->getValue();
                    if ($value !== null) {
                        $results[] = $this->cleanSnmpValue((string) $value);
                    }
                } catch (\Exception $e) {
                    break;
                }
            }

            return $results;
        } catch (\Exception $e) {
            throw $e;
        }
    }

    /**
     * Walk an OID tree and return OIDs as keys
     */
    public function realWalk(Device $device, string $oid): array
    {
        try {
            $client = $this->getClient($device);
            // FreeDSx expects no leading dot for subtree check
            $oid = ltrim($oid, '.');
            $walk = $client->walk($oid);
            // Windows SNMP agent often has issues with GetBulk on hrStorageTable
            $walk->useGetBulk(false);
            $results = [];

            while ($walk->hasOids()) {
                try {
                    $nextOid = $walk->next();
                    $oidString = $nextOid->getOid();
                    $value = $nextOid->getValue();
                    // Use numeric OID as key
                    $results[$oidString] = $value !== null ? (string) $value : '';
                } catch (\Exception $e) {
                    break;
                }
            }

            return $results;
        } catch (\Exception $e) {
            throw $e;
        }
    }

    /**
     * Get SNMP Client
     */
    private function getClient(Device $device): SnmpClient
    {
        $host = $device->ip_address;
        $port = $device->snmp_port ?: 161;
        $timeout = $device->snmp_timeout ?: 1;

        // ndum/laravel-snmp uses 'version' as integer: 1, 2, 3
        $version = $device->snmp_version === Device::SNMP_V3 ? 3 : 2;

        if ($device->snmp_version === Device::SNMP_V3) {
            $client = $this->snmp->newClient(
                $host,
                $version,
                '', // Community not used in v3 usually, but might be required param.
                $port,
                'udp',
                $device->snmp_username,
                (bool) $device->snmp_auth_password, // use_auth
                $device->snmp_auth_protocol,
                $device->snmp_auth_password,
                (bool) $device->snmp_priv_password, // use_priv
                $device->snmp_priv_protocol,
                $device->snmp_priv_password
            );

            $options = $client->getOptions();
            $options['timeout_connect'] = $timeout;
            $options['timeout_read'] = $timeout;
            $options['retries'] = $device->snmp_retries ?? 3;
            $client->setOptions($options);

            return $client;
        }

        $client = $this->snmp->newClient(
            $host,
            $version,
            $device->snmp_community ?? 'public',
            $port
        );

        $options = $client->getOptions();
        $options['timeout_connect'] = $timeout;
        $options['timeout_read'] = $timeout;
        $options['retries'] = $device->snmp_retries ?? 3;
        $client->setOptions($options);

        return $client;
    }

    /**
     * Clean SNMP value - simplified for FreeDSx/SNMP
     */
    private function cleanSnmpValue(mixed $value): mixed
    {
        // FreeDSx might return OID objects or other types.
        if (is_object($value) && method_exists($value, '__toString')) {
            $value = (string) $value;
        }

        // Remove quotes if present
        $value = trim((string) $value, '"\'');

        // Try to convert to number if numeric
        if (is_numeric($value)) {
            return strpos($value, '.') !== false ? (float) $value : (int) $value;
        }

        return $value;
    }

    /**
     * Get suggestion for fixing connection issues
     */
    private function getSuggestion(Device $device): string
    {
        $suggestions = [
            'Check if the device IP address is correct and reachable',
            'Verify SNMP is enabled on the device',
            'Check if the community string is correct',
            'Ensure firewall allows UDP port 161',
        ];

        if ($device->snmp_version === Device::SNMP_V3) {
            $suggestions = [
                'Verify SNMPv3 username is correct',
                'Check authentication protocol and password',
                'Verify privacy protocol and password',
                'Ensure security level matches device configuration',
            ];
        }

        return implode('. ', $suggestions);
    }

    /**
     * Get running processes
     */
    public function getProcesses(Device $device): array
    {
        try {
            // Get PIDs (index)
            $pids = $this->walk($device, Metric::STANDARD_OIDS['hrSWRunIndex']);

            if (empty($pids)) {
                return [];
            }

            // Get other process details
            $names = $this->walk($device, Metric::STANDARD_OIDS['hrSWRunName']);
            $types = $this->walk($device, Metric::STANDARD_OIDS['hrSWRunType']);
            $statuses = $this->walk($device, Metric::STANDARD_OIDS['hrSWRunStatus']);
            $cpus = $this->walk($device, Metric::STANDARD_OIDS['hrSWRunPerfCPU']);
            $memories = $this->walk($device, Metric::STANDARD_OIDS['hrSWRunPerfMem']);

            // Normalize arrays to ensure we can access by index
            $pids = array_values($pids);
            $names = array_values($names);
            $types = array_values($types);
            $statuses = array_values($statuses);
            $cpus = array_values($cpus);
            $memories = array_values($memories);

            $processes = [];
            foreach ($pids as $index => $pid) {
                // hrSWRunStatus: 1=running, 2=runnable, 3=notRunnable, 4=invalid
                $statusVal = $statuses[$index] ?? 1;
                $statusMap = [
                    1 => 'running',
                    2 => 'runnable',
                    3 => 'stopped',
                    4 => 'invalid',
                    0 => 'unknown'
                ];
                $status = $statusMap[$statusVal] ?? 'unknown';

                $processes[] = [
                    'pid' => (int) $pid,
                    'name' => $names[$index] ?? 'Unknown',
                    'type' => (int) ($types[$index] ?? 1),
                    'status' => $status,
                    'cpu_time' => (int) ($cpus[$index] ?? 0), // Centi-seconds
                    'memory' => (int) ($memories[$index] ?? 0), // KBytes
                ];
            }

            // Sort by Memory usage desc by default
            usort($processes, fn($a, $b) => $b['memory'] <=> $a['memory']);

            // Limit to top 100
            return array_slice($processes, 0, 100);
        } catch (Exception $e) {
            Log::warning('Failed to get processes', [
                'device_id' => $device->id,
                'error' => $e->getMessage(),
            ]);
            return [];
        }
    }
}
