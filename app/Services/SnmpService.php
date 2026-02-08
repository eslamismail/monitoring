<?php

namespace App\Services;

use App\Models\Device;
use App\Models\Metric;
use Exception;
use Illuminate\Support\Facades\Log;

class SnmpService
{
    public function __construct()
    {
        // Disable MIB loading to suppress "Cannot find module" warnings on Windows
        // SNMP still works fine with numeric OIDs
        putenv('MIBS=');
    }

    /**
     * Test SNMP connection to a device
     */
    public function testConnection(Device $device): array
    {
        try {
            $session = $this->createSession($device);

            if (!$session) {
                return [
                    'success' => false,
                    'message' => 'Failed to create SNMP session',
                ];
            }

            // Try to get sysDescr
            @snmp_set_quick_print(true);
            $sysDescr = @snmpget(
                $device->ip_address,
                $this->getCommunity($device),
                Metric::STANDARD_OIDS['sysDescr'],
                $device->snmp_timeout,
                $device->snmp_retries
            );

            if ($sysDescr === false) {
                return [
                    'success' => false,
                    'message' => 'SNMP connection failed: ' . $this->getLastError(),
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
        if ($device->snmp_version === Device::SNMP_V3) {
            return $this->getV3($device, $oid);
        }

        $result = @snmpget(
            $device->ip_address . ':' . $device->snmp_port,
            $device->snmp_community ?? 'public',
            $oid,
            $device->snmp_timeout,
            $device->snmp_retries
        );

        if ($result === false) {
            throw new Exception('SNMP GET failed: ' . $this->getLastError());
        }

        return $this->cleanSnmpValue($result);
    }

    /**
     * Get SNMP v3 value
     */
    private function getV3(Device $device, string $oid): mixed
    {
        $result = @snmp3_get(
            $device->ip_address . ':' . $device->snmp_port,
            $device->snmp_username ?? '',
            $device->snmp_security_level ?? 'authPriv',
            $device->snmp_auth_protocol ?? 'SHA',
            $device->snmp_auth_password ?? '',
            $device->snmp_priv_protocol ?? 'AES',
            $device->snmp_priv_password ?? '',
            $oid,
            $device->snmp_timeout,
            $device->snmp_retries
        );

        if ($result === false) {
            throw new Exception('SNMPv3 GET failed: ' . $this->getLastError());
        }

        return $this->cleanSnmpValue($result);
    }

    /**
     * Walk an OID tree
     */
    public function walk(Device $device, string $oid): array
    {
        if ($device->snmp_version === Device::SNMP_V3) {
            return $this->walkV3($device, $oid);
        }

        $result = @snmpwalk(
            $device->ip_address . ':' . $device->snmp_port,
            $device->snmp_community ?? 'public',
            $oid,
            $device->snmp_timeout,
            $device->snmp_retries
        );

        if ($result === false) {
            throw new Exception('SNMP WALK failed: ' . $this->getLastError());
        }

        return array_map([$this, 'cleanSnmpValue'], $result);
    }

    /**
     * Walk SNMP v3
     */
    private function walkV3(Device $device, string $oid): array
    {
        $result = @snmp3_walk(
            $device->ip_address . ':' . $device->snmp_port,
            $device->snmp_username ?? '',
            $device->snmp_security_level ?? 'authPriv',
            $device->snmp_auth_protocol ?? 'SHA',
            $device->snmp_auth_password ?? '',
            $device->snmp_priv_protocol ?? 'AES',
            $device->snmp_priv_password ?? '',
            $oid,
            $device->snmp_timeout,
            $device->snmp_retries
        );

        if ($result === false) {
            throw new Exception('SNMPv3 WALK failed: ' . $this->getLastError());
        }

        return array_map([$this, 'cleanSnmpValue'], $result);
    }

    /**
     * Get CPU usage (averaged across all cores)
     */
    public function getCpuUsage(Device $device): ?float
    {
        try {
            $cpuLoads = $this->walk($device, Metric::STANDARD_OIDS['hrProcessorLoad']);
            if (empty($cpuLoads)) {
                return null;
            }
            return array_sum($cpuLoads) / count($cpuLoads);
        } catch (Exception $e) {
            Log::warning('Failed to get CPU usage', [
                'device_id' => $device->id,
                'error' => $e->getMessage(),
            ]);
            return null;
        }
    }

    /**
     * Get memory usage percentage
     */
    public function getMemoryUsage(Device $device): ?array
    {
        try {
            $storageDescr = $this->walk($device, Metric::STANDARD_OIDS['hrStorageDescr']);
            $storageSize = $this->walk($device, Metric::STANDARD_OIDS['hrStorageSize']);
            $storageUsed = $this->walk($device, Metric::STANDARD_OIDS['hrStorageUsed']);

            // Find physical memory entries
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
                            'percentage' => ($used / $size) * 100,
                            'used' => $used,
                            'total' => $size,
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

    /**
     * Get disk usage for all partitions
     */
    public function getDiskUsage(Device $device): array
    {
        try {
            $storageDescr = $this->walk($device, Metric::STANDARD_OIDS['hrStorageDescr']);
            $storageSize = $this->walk($device, Metric::STANDARD_OIDS['hrStorageSize']);
            $storageUsed = $this->walk($device, Metric::STANDARD_OIDS['hrStorageUsed']);

            $disks = [];
            foreach ($storageDescr as $index => $descr) {
                // Skip non-disk entries
                if (
                    stripos($descr, 'Memory') !== false ||
                    stripos($descr, 'Swap') !== false ||
                    stripos($descr, 'Virtual') !== false
                ) {
                    continue;
                }

                // Include disk-like entries
                if (preg_match('/^\/|^[A-Z]:|\bdisk\b|\bstorage\b/i', $descr)) {
                    $size = $storageSize[$index] ?? 0;
                    $used = $storageUsed[$index] ?? 0;

                    if ($size > 0) {
                        $disks[] = [
                            'name' => $descr,
                            'percentage' => ($used / $size) * 100,
                            'used' => $used,
                            'total' => $size,
                        ];
                    }
                }
            }

            return $disks;
        } catch (Exception $e) {
            Log::warning('Failed to get disk usage', [
                'device_id' => $device->id,
                'error' => $e->getMessage(),
            ]);
            return [];
        }
    }

    /**
     * Get network interface statistics
     */
    public function getNetworkStats(Device $device): array
    {
        try {
            $ifDescr = $this->walk($device, Metric::STANDARD_OIDS['ifDescr']);
            $ifInOctets = $this->walk($device, Metric::STANDARD_OIDS['ifInOctets']);
            $ifOutOctets = $this->walk($device, Metric::STANDARD_OIDS['ifOutOctets']);
            $ifOperStatus = $this->walk($device, Metric::STANDARD_OIDS['ifOperStatus']);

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

    /**
     * Get system uptime in seconds
     */
    public function getUptime(Device $device): ?int
    {
        try {
            $uptime = $this->get($device, Metric::STANDARD_OIDS['sysUpTime']);
            // SNMP returns uptime in hundredths of seconds
            return (int) ($uptime / 100);
        } catch (Exception $e) {
            Log::warning('Failed to get uptime', [
                'device_id' => $device->id,
                'error' => $e->getMessage(),
            ]);
            return null;
        }
    }

    /**
     * Clean SNMP value (remove type prefixes)
     */
    private function cleanSnmpValue(string $value): mixed
    {
        // Remove SNMP type prefixes like "STRING: ", "INTEGER: ", etc.
        $value = preg_replace('/^(STRING|INTEGER|Gauge32|Counter32|Counter64|Timeticks|OID|IpAddress|Hex-STRING):\s*/i', '', $value);

        // Remove quotes
        $value = trim($value, '"\'');

        // Handle Timeticks format "(12345) 0:00:01.23"
        if (preg_match('/^\((\d+)\)/', $value, $matches)) {
            return (int) $matches[1];
        }

        // Try to convert to number if numeric
        if (is_numeric($value)) {
            return strpos($value, '.') !== false ? (float) $value : (int) $value;
        }

        return $value;
    }

    /**
     * Get SNMP community string
     */
    private function getCommunity(Device $device): string
    {
        return $device->snmp_community ?? 'public';
    }

    /**
     * Create SNMP session (placeholder for future enhancement)
     */
    private function createSession(Device $device): bool
    {
        // Verify SNMP extension is loaded
        if (!extension_loaded('snmp')) {
            throw new Exception('PHP SNMP extension is not loaded');
        }
        return true;
    }

    /**
     * Get last SNMP error
     */
    private function getLastError(): string
    {
        $error = error_get_last();
        return $error['message'] ?? 'Unknown error';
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
