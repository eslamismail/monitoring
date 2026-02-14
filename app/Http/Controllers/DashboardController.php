<?php

namespace App\Http\Controllers;

use App\Models\Device;
use App\Models\Incident;
use App\Models\Metric;
use App\Services\AlertEngineService;
use App\Services\MetricCollectorService;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class DashboardController extends Controller
{
    public function __construct(
        private MetricCollectorService $metricCollector,
        private AlertEngineService $alertEngine
    ) {
    }

    public function index(): Response
    {
        // Device statistics
        $deviceStats = Device::selectRaw('
            COUNT(*) as total,
            SUM(CASE WHEN status = "online" THEN 1 ELSE 0 END) as online,
            SUM(CASE WHEN status = "offline" THEN 1 ELSE 0 END) as offline,
            SUM(CASE WHEN status = "warning" THEN 1 ELSE 0 END) as warning,
            SUM(CASE WHEN status = "critical" THEN 1 ELSE 0 END) as critical
        ')->first();

        // Active incidents
        $activeIncidents = Incident::active()
            ->with(['device:id,name,ip_address', 'alert:id,name'])
            ->orderByDesc('triggered_at')
            ->limit(10)
            ->get()
            ->map(fn($incident) => [
                'id' => $incident->id,
                'device_name' => $incident->device->name,
                'device_ip' => $incident->device->ip_address,
                'message' => $incident->message,
                'severity' => $incident->severity,
                'status' => $incident->status,
                'triggered_at' => $incident->triggered_at->diffForHumans(),
            ]);

        // Recent devices with their latest metrics
        $devices = Device::with(['group:id,name,color'])
            ->orderBy('name')
            ->limit(20)
            ->get()
            ->map(fn($device) => [
                'id' => $device->id,
                'name' => $device->name,
                'ip_address' => $device->ip_address,
                'status' => $device->status,
                'status_color' => $device->status_color,
                'group' => $device->group?->name,
                'group_color' => $device->group?->color,
                'last_polled' => $device->last_polled_at?->diffForHumans(),
            ]);

        // Get latest metrics for quick overview (average CPU, Memory across all devices)
        $latestMetrics = Metric::selectRaw('
            metric_type,
            AVG(value) as avg_value
        ')
            ->whereIn('metric_type', ['cpu', 'memory'])
            ->where('collected_at', '>=', now()->subMinutes(5))
            ->groupBy('metric_type')
            ->pluck('avg_value', 'metric_type');

        // Get historical metrics for charts (last 24 hours, hourly average)
        $historyMetrics = Metric::selectRaw('
            metric_type,
            DATE_FORMAT(collected_at, "%Y-%m-%d %H:00:00") as hour,
            AVG(value) as avg_value
        ')
            ->whereIn('metric_type', ['cpu', 'memory'])
            ->where('collected_at', '>=', now()->subHours(24))
            ->groupBy('metric_type', 'hour')
            ->orderBy('hour')
            ->get()
            ->groupBy('metric_type')
            ->map(function ($metrics) {
                return $metrics->map(function ($metric) {
                    return [
                        strtotime($metric->hour) * 1000, // JS timestamp
                        round((float) $metric->avg_value, 2),
                    ];
                })->values();
            });

        return Inertia::render('Dashboard', [
            'stats' => [
                'devices' => [
                    'total' => (int) $deviceStats->total,
                    'online' => (int) $deviceStats->online,
                    'offline' => (int) $deviceStats->offline,
                    'warning' => (int) $deviceStats->warning,
                    'critical' => (int) $deviceStats->critical,
                ],
                'incidents' => $activeIncidents->count(),
                'avgCpu' => round($latestMetrics['cpu'] ?? 0, 1),
                'avgMemory' => round($latestMetrics['memory'] ?? 0, 1),
                'history' => [
                    'cpu' => $historyMetrics['cpu'] ?? [],
                    'memory' => $historyMetrics['memory'] ?? [],
                ],
            ],
            'incidents' => $activeIncidents,
            'devices' => $devices,
        ]);
    }
}
