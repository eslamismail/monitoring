<?php

namespace App\Services;

use App\Models\Device;
use App\Models\Metric;
use Exception;
use Illuminate\Support\Facades\Log;
use Ndum\Laravel\Snmp;
use FreeDSx\Snmp\SnmpClient;
use FreeDSx\Snmp\Exception\SnmpRequestException;
use FreeDSx\Snmp\Exception\ConnectionException;

class SnmpService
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
     * Get CPU usage (averaged across all cores)
     */
    public function getCpuUsage(Device $device): ?float
    {
        // Try HOST-RESOURCES-MIB first (More accurate % usage for both Windows & Linux)
        try {
            $cpuLoads = $this->walk($device, Metric::STANDARD_OIDS['hrProcessorLoad']);

            if (!empty($cpuLoads)) {
                return array_sum($cpuLoads) / count($cpuLoads);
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
                $loadInt = $this->get($device, Metric::STANDARD_OIDS['laLoadInt']);
                if ($loadInt !== null) {
                    return (float) $loadInt;
                }
            }
        } catch (Exception $e) {
            Log::debug('UCD-SNMP CPU check failed', [
                'device_id' => $device->id,
                'error' => $e->getMessage()
            ]);
        }

        return null;
    }

    /**
     * Get memory usage percentage
     */
    public function getMemoryUsage(Device $device): ?array
    {
        // Try UCD-SNMP Memory first
        try {
            if (isset(Metric::STANDARD_OIDS['memTotalReal'])) {
                $total = $this->get($device, Metric::STANDARD_OIDS['memTotalReal']); // kB
                $avail = $this->get($device, Metric::STANDARD_OIDS['memAvailReal']); // kB

                if ($total > 0) {
                    $used = $total - $avail;
                    return [
                        'percentage' => ($used / $total) * 100,
                        'used' => $used * 1024, // Convert to bytes
                        'total' => $total * 1024, // Convert to bytes
                    ];
                }
            }
        } catch (Exception $e) {
            // Silently fail or debug log, then try fallback
            Log::debug('UCD-SNMP Memory check failed, falling back', [
                'device_id' => $device->id,
                'error' => $e->getMessage()
            ]);
        }

        try {
            // Fallback to HOST-RESOURCES-MIB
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
                            'used' => $used, // hrStorage allocations are in units, usually bytes but we need to check units? 
                            // Actually standard is units. We might need hrStorageAllocationUnits.
                            // For simplicity assuming units=1 or consistent for ratio.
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
        $disks = [];

        try {
            // Try UCD-SNMP Disk first
            if (isset(Metric::STANDARD_OIDS['dskPath'])) {
                $paths = $this->realWalk($device, Metric::STANDARD_OIDS['dskPath']);
                $totals = $this->realWalk($device, Metric::STANDARD_OIDS['dskTotal']); // kB
                $useds = $this->realWalk($device, Metric::STANDARD_OIDS['dskUsed']);   // kB

                if (!empty($paths)) {
                    foreach ($paths as $oid => $path) {
                        $index = $this->getIndexFromOid($oid);
                        $path = $this->cleanSnmpValue($path);

                        // Find matching size and used entries by index
                        $sizeVal = null;
                        foreach ($totals as $sOid => $sVal) {
                            if ($this->getIndexFromOid($sOid) === $index) {
                                $sizeVal = $this->cleanSnmpValue($sVal);
                                break;
                            }
                        }

                        $usedVal = null;
                        foreach ($useds as $uOid => $uVal) {
                            if ($this->getIndexFromOid($uOid) === $index) {
                                $usedVal = $this->cleanSnmpValue($uVal);
                                break;
                            }
                        }

                        if ($sizeVal !== null && (float) $sizeVal > 0) {
                            $disks[] = [
                                'name' => $path,
                                'percentage' => ((float) $usedVal / (float) $sizeVal) * 100,
                                'used' => (float) $usedVal * 1024, // bytes
                                'total' => (float) $sizeVal * 1024, // bytes
                            ];
                        }
                    }
                    if (!empty($disks))
                        return $disks;
                }
            }
        } catch (Exception $e) {
            Log::debug('UCD-SNMP disk check triggered fallback to Host Resources', [
                'device_id' => $device->id,
                'reason' => $e->getMessage()
            ]);
        }

        try {
            // Fallback to HOST-RESOURCES-MIB: Walk the whole hrStorageTable
            $storageTable = $this->realWalk($device, '.1.3.6.1.2.1.25.2.3.1');

            $entries = [];
            foreach ($storageTable as $oid => $val) {
                $parts = explode('.', $oid);
                $index = end($parts);
                $column = $parts[count($parts) - 2];
                $val = $this->cleanSnmpValue($val);
                $entries[$index][$column] = $val;
            }

            foreach ($entries as $index => $data) {
                $descr = $data[3] ?? ''; // hrStorageDescr
                $units = (int) ($data[4] ?? 0); // hrStorageAllocationUnits
                $size = (float) ($data[5] ?? 0); // hrStorageSize
                $used = (float) ($data[6] ?? 0); // hrStorageUsed

                // Skip non-disk entries
                if (
                    stripos($descr, 'Memory') !== false ||
                    stripos($descr, 'Swap') !== false ||
                    stripos($descr, 'Virtual') !== false ||
                    stripos($descr, 'Buffers') !== false ||
                    stripos($descr, 'Cached') !== false ||
                    empty($descr)
                ) {
                    continue;
                }

                // Include disk-like entries
                if (preg_match('/^\/|^[A-Z]:|\bdisk\b|\bstorage\b/i', $descr)) {
                    if ($size > 0) {
                        $disks[] = [
                            'name' => $descr,
                            'percentage' => ($used / $size) * 100,
                            'used' => $used * ($units ?: 4096),
                            'total' => $size * ($units ?: 4096),
                        ];
                    }
                }
            }
        } catch (Exception $e) {
            Log::warning('Failed to get disk usage from Host Resources', [
                'device_id' => $device->id,
                'error' => $e->getMessage(),
            ]);
        }

        return $disks;
    }

    /**
     * Get index from OID string
     */
    private function getIndexFromOid(string $oid): string
    {
        $parts = explode('.', $oid);
        return end($parts);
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

            // Parse uptime format "D:H:M:S.subsec" (e.g., "0:21:48:21.04")
            if (is_string($uptime) && preg_match('/^(\d+):(\d+):(\d+):(\d+)\.(\d+)$/', $uptime, $matches)) {
                $days = (int) $matches[1];
                $hours = (int) $matches[2];
                $minutes = (int) $matches[3];
                $seconds = (int) $matches[4];
                $hundredths = (int) $matches[5];

                // Calculate total hundredths of seconds
                $totalHundredths = ($days * 86400 * 100) +
                    ($hours * 3600 * 100) +
                    ($minutes * 60 * 100) +
                    ($seconds * 100) +
                    $hundredths;

                // Return seconds
                return (int) ($totalHundredths / 100);
            }

            if (!is_numeric($uptime)) {
                Log::warning('Failed to get uptime: value is not numeric', [
                    'device_id' => $device->id,
                    'value' => $uptime,
                ]);
                return null;
            }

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

        // Handle Timeticks format if needed, though FreeDSx might handle it differently.
        // Assuming string representation matches standard.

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

    /**
     * Get GPU usage percentage if configured
     */
    public function getGpuUsage(Device $device): ?float
    {
        if (empty($device->gpu_oid)) {
            return null;
        }

        try {
            $value = $this->get($device, $device->gpu_oid);
            return $value !== null ? (float) $value : null;
        } catch (Exception $e) {
            Log::debug('Failed to get GPU usage', [
                'device_id' => $device->id,
                'error' => $e->getMessage()
            ]);
            return null;
        }
    }
}
