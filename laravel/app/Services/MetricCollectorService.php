<?php

namespace App\Services;

use App\Factories\MetricCollectorFactory;
use App\Models\Device;
use App\Models\Incident;
use App\Models\Metric;
use App\Events\MetricsUpdated;
use App\Services\Collectors\DiskCollector;
use App\Services\Collectors\NetworkCollector;
use Exception;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Cache;

class MetricCollectorService
{
    public function __construct(
        private MetricCollectorFactory $factory,
        private AlertEngineService $alertEngine,
    ) {
    }

    /**
     * Collect metrics for a single device using the factory pattern.
     *
     * Instead of calling each metric method individually, the factory
     * creates the appropriate set of collectors for the device, and
     * each collector handles its own SNMP logic.
     */
    public function collectForDevice(Device $device): array
    {
        $metrics = [];
        $now = now();
        $success = true;

        try {
            $collectors = $this->factory->createForDevice($device);

            foreach ($collectors as $collector) {
                try {
                    // Disk and Network collectors return multiple results
                    if ($collector instanceof DiskCollector) {
                        $disks = $collector->collectAll($device);
                        foreach ($disks as $disk) {
                            $metrics[] = $this->createMetric(
                                $device,
                                Metric::TYPE_DISK,
                                $disk['value'],
                                $disk['unit'],
                                $now,
                                $disk['identifier'] ?? null,
                                $disk['metadata'] ?? null,
                            );
                        }
                    } elseif ($collector instanceof NetworkCollector) {
                        $interfaces = $collector->collectAll($device);
                        foreach (array_slice($interfaces, 0, 10) as $iface) {
                            $metrics[] = $this->createMetric(
                                $device,
                                Metric::TYPE_NETWORK_IN,
                                $iface['in_octets'],
                                'bytes',
                                $now,
                                $iface['name'],
                                ['status' => $iface['status']],
                            );
                            $metrics[] = $this->createMetric(
                                $device,
                                Metric::TYPE_NETWORK_OUT,
                                $iface['out_octets'],
                                'bytes',
                                $now,
                                $iface['name'],
                                ['status' => $iface['status']],
                            );
                        }
                    } else {
                        // Standard single-value collectors (CPU, Memory, GPU, Uptime)
                        $result = $collector->collect($device);
                        if ($result !== null) {
                            $metrics[] = $this->createMetric(
                                $device,
                                $collector->getType(),
                                $result['value'],
                                $result['unit'],
                                $now,
                                $result['identifier'] ?? null,
                                $result['metadata'] ?? null,
                            );
                        }
                    }
                } catch (Exception $e) {
                    Log::debug("Collector {$collector->getType()} failed", [
                        'device_id' => $device->id,
                        'error' => $e->getMessage(),
                    ]);
                }
            }

            // If no metrics were collected, consider the device offline/unreachable
            if (empty($metrics)) {
                throw new Exception("No metrics could be collected from device");
            }

            // Update device status
            $device->update([
                'status' => Device::STATUS_ONLINE,
                'last_polled_at' => $now,
                'last_successful_poll_at' => $now,
            ]);

        } catch (Exception $e) {
            $success = false;
            Log::error('Metric collection failed', [
                'device_id' => $device->id,
                'error' => $e->getMessage(),
            ]);

            $device->update([
                'status' => Device::STATUS_OFFLINE,
                'last_polled_at' => $now,
            ]);

            // Broadcast update even on failure so frontend reflects offline status
            event(new MetricsUpdated($device, []));
        }

        // Save metrics to database
        if (!empty($metrics)) {
            Metric::insert($metrics);

            // Evaluate alerts
            $this->alertEngine->evaluateDevice($device, $metrics);

            // Calculate global stats for dashboard
            $globalStats = $this->getGlobalAverages();

            // Broadcast update
            event(new MetricsUpdated($device, $metrics, $globalStats));
        }

        return [
            'success' => $success,
            'device_id' => $device->id,
            'metrics_count' => count($metrics),
        ];
    }

    /**
     * Get global average metrics for dashboard
     */
    private function getGlobalAverages(): array
    {
        return Metric::selectRaw('
            metric_type,
            AVG(value) as avg_value
        ')
            ->whereIn('metric_type', ['cpu', 'memory'])
            ->where('collected_at', '>=', now()->subMinutes(5))
            ->groupBy('metric_type')
            ->pluck('avg_value', 'metric_type')
            ->map(fn($val) => round((float) $val, 1))
            ->toArray();
    }

    /**
     * Collect metrics for all devices due for polling
     */
    public function collectAll(): array
    {
        $results = [];
        $devices = Device::where(function ($query) {
            $query->whereNull('last_polled_at')
                ->orWhereRaw('last_polled_at < DATE_SUB(NOW(), INTERVAL polling_interval SECOND)');
        })->get();

        foreach ($devices as $device) {
            $results[] = $this->collectForDevice($device);
        }

        return $results;
    }

    /**
     * Create metric array for bulk insert
     */
    private function createMetric(
        Device $device,
        string $type,
        float $value,
        string $unit,
        $collectedAt,
        ?string $identifier = null,
        ?array $metadata = null
    ): array {
        return [
            'device_id' => $device->id,
            'metric_type' => $type,
            'value' => $value,
            'unit' => $unit,
            'identifier' => $identifier,
            'metadata' => $metadata ? json_encode($metadata) : null,
            'collected_at' => $collectedAt,
        ];
    }

    /**
     * Get dashboard statistics (cached)
     */
    public function getDashboardStats(): array
    {
        return Cache::remember('dashboard_stats', 60, function () {
            $devices = Device::selectRaw('
                COUNT(*) as total,
                SUM(CASE WHEN status = "online" THEN 1 ELSE 0 END) as online,
                SUM(CASE WHEN status = "offline" THEN 1 ELSE 0 END) as offline,
                SUM(CASE WHEN status = "warning" THEN 1 ELSE 0 END) as warning,
                SUM(CASE WHEN status = "critical" THEN 1 ELSE 0 END) as critical
            ')->first();

            return [
                'devices' => [
                    'total' => (int) $devices->total,
                    'online' => (int) $devices->online,
                    'offline' => (int) $devices->offline,
                    'warning' => (int) $devices->warning,
                    'critical' => (int) $devices->critical,
                ],
                'active_incidents' => Incident::active()->count(),
            ];
        });
    }
}
