<?php

namespace App\Services\Collectors;

use App\Contracts\MetricCollectorInterface;
use App\Contracts\SnmpClientInterface;
use App\Models\Device;
use App\Models\Metric;
use Exception;
use Illuminate\Support\Facades\Log;

/**
 * Collects disk usage for all partitions via SNMP.
 *
 * Strategy: tries UCD-SNMP dskTable first, then falls back to
 * HOST-RESOURCES-MIB hrStorageTable for disk-like entries.
 *
 * Returns multiple results (one per partition) via collectAll().
 */
class DiskCollector implements MetricCollectorInterface
{
    public function __construct(
        private SnmpClientInterface $snmpClient,
    ) {
    }

    public function getType(): string
    {
        return Metric::TYPE_DISK;
    }

    public function supports(Device $device): bool
    {
        return true;
    }

    /**
     * Collect primary disk metric (first partition).
     *
     * For multi-partition support, use collectAll().
     */
    public function collect(Device $device): ?array
    {
        $disks = $this->collectAll($device);

        if (empty($disks)) {
            return null;
        }

        // Return the first partition as the primary metric
        return $disks[0];
    }

    /**
     * Collect disk usage for all partitions.
     *
     * @return array[] Array of metric data, one per partition.
     */
    public function collectAll(Device $device): array
    {
        $disks = [];

        // Try UCD-SNMP Disk first
        try {
            if (isset(Metric::STANDARD_OIDS['dskPath'])) {
                $paths = $this->snmpClient->realWalk($device, Metric::STANDARD_OIDS['dskPath']);
                $totals = $this->snmpClient->realWalk($device, Metric::STANDARD_OIDS['dskTotal']); // kB
                $useds = $this->snmpClient->realWalk($device, Metric::STANDARD_OIDS['dskUsed']);   // kB

                if (!empty($paths)) {
                    foreach ($paths as $oid => $path) {
                        $index = $this->getIndexFromOid($oid);

                        // Find matching size and used entries by index
                        $sizeVal = $this->findByIndex($totals, $index);
                        $usedVal = $this->findByIndex($useds, $index);

                        if ($sizeVal !== null && (float) $sizeVal > 0) {
                            $disks[] = [
                                'value' => ((float) $usedVal / (float) $sizeVal) * 100,
                                'unit' => '%',
                                'identifier' => $path,
                                'metadata' => [
                                    'used' => (float) $usedVal * 1024,  // bytes
                                    'total' => (float) $sizeVal * 1024,
                                ],
                            ];
                        }
                    }
                    if (!empty($disks)) {
                        return $disks;
                    }
                }
            }
        } catch (Exception $e) {
            Log::debug('UCD-SNMP disk check triggered fallback to Host Resources', [
                'device_id' => $device->id,
                'reason' => $e->getMessage(),
            ]);
        }

        // Fallback to HOST-RESOURCES-MIB
        try {
            $storageTable = $this->snmpClient->realWalk($device, '.1.3.6.1.2.1.25.2.3.1');

            $entries = [];
            foreach ($storageTable as $oid => $val) {
                $parts = explode('.', $oid);
                $index = end($parts);
                $column = $parts[count($parts) - 2];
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
                            'value' => ($used / $size) * 100,
                            'unit' => '%',
                            'identifier' => $descr,
                            'metadata' => [
                                'used' => $used * ($units ?: 4096),
                                'total' => $size * ($units ?: 4096),
                            ],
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
     * Extract the trailing index from an OID string.
     */
    private function getIndexFromOid(string $oid): string
    {
        $parts = explode('.', $oid);
        return end($parts);
    }

    /**
     * Find a value in a realWalk result set matching the given index.
     */
    private function findByIndex(array $data, string $index): mixed
    {
        foreach ($data as $oid => $val) {
            if ($this->getIndexFromOid($oid) === $index) {
                return $val;
            }
        }
        return null;
    }
}
