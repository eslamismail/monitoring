<?php

namespace App\Events;

use App\Models\Device;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcast;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

class MetricsUpdated implements ShouldBroadcast
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public function __construct(
        public Device $device,
        public array $metrics,
        public array $globalStats = []
    ) {
    }

    public function broadcastOn(): array
    {
        return [
            new PrivateChannel('dashboard'),
            new PrivateChannel('device.' . $this->device->id),
        ];
    }

    public function broadcastAs(): string
    {
        return 'metrics.updated';
    }

    public function broadcastWith(): array
    {
        // Flat array format: [{ type, value, unit, identifier, metadata }, ...]
        // Matches Show.vue WebSocket handler: event.metrics.forEach(metric => ...)
        $metricsArray = array_values(array_map(function (array $metric) {
            $metadata = $metric['metadata'] ?? null;
            if (is_string($metadata)) {
                $metadata = json_decode($metadata, true);
            }

            return [
                'type' => $metric['metric_type'],
                'value' => $metric['value'],
                'unit' => $metric['unit'] ?? null,
                'identifier' => $metric['identifier'] ?? null,
                'metadata' => $metadata,
            ];
        }, $this->metrics));

        return [
            'device_id' => $this->device->id,
            'device_name' => $this->device->name,
            'last_polled_at' => $this->device->last_polled_at,
            'status' => $this->device->status,
            'metrics' => $metricsArray,
            'global_stats' => $this->globalStats,
            'updated_at' => now()->toISOString(),
        ];
    }

}
