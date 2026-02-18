<?php

namespace App\Services;

use App\Models\Device;
use App\Models\Metric;
use App\Models\Incident;
use App\Events\MetricsUpdated;
use Exception;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Cache;

class MetricCollectorService
{
    public function __construct(
        private SnmpService $snmpService,
        private AlertEngineService $alertEngine
    ) {
    }

    /**
     * Collect metrics for a single device
     */
    public function collectForDevice(Device $device): array
    {
        $metrics = [];
        $now = now();
        $success = true;

        try {
            // CPU Usage
            $cpu = $this->snmpService->getCpuUsage($device);
            if ($cpu !== null) {
                $metrics[] = $this->createMetric($device, Metric::TYPE_CPU, $cpu, '%', $now);
            }

            // Memory Usage
            $memory = $this->snmpService->getMemoryUsage($device);
            if ($memory) {
                $metrics[] = $this->createMetric(
                    $device,
                    Metric::TYPE_MEMORY,
                    $memory['percentage'],
                    '%',
                    $now,
                    null,
                    ['used' => $memory['used'], 'total' => $memory['total']]
                );
            }

            // GPU Usage
            $gpu = $this->snmpService->getGpuUsage($device);
            if ($gpu !== null) {
                $metrics[] = $this->createMetric($device, Metric::TYPE_GPU, $gpu, '%', $now);
            }

            // Disk Usage (first/primary disk)
            $disks = $this->snmpService->getDiskUsage($device);
            foreach ($disks as $disk) {
                $metrics[] = $this->createMetric(
                    $device,
                    Metric::TYPE_DISK,
                    $disk['percentage'],
                    '%',
                    $now,
                    $disk['name'],
                    ['used' => $disk['used'], 'total' => $disk['total']]
                );
            }

            // Network (primary interfaces)
            $interfaces = $this->snmpService->getNetworkStats($device);
            foreach (array_slice($interfaces, 0, 10) as $iface) {
                $metrics[] = $this->createMetric(
                    $device,
                    Metric::TYPE_NETWORK_IN,
                    $iface['in_octets'],
                    'bytes',
                    $now,
                    $iface['name'],
                    ['status' => $iface['status']]
                );
                $metrics[] = $this->createMetric(
                    $device,
                    Metric::TYPE_NETWORK_OUT,
                    $iface['out_octets'],
                    'bytes',
                    $now,
                    $iface['name'],
                    ['status' => $iface['status']]
                );
            }

            // Uptime
            $uptime = $this->snmpService->getUptime($device);
            if ($uptime !== null) {
                $metrics[] = $this->createMetric($device, Metric::TYPE_UPTIME, $uptime, 'seconds', $now);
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
