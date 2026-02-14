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
        return [
            'device_id' => $this->device->id,
            'device_name' => $this->device->name,
            'last_polled_at' => $this->device->last_polled_at,
            'status' => $this->device->status,
            'metrics' => collect($this->metrics)->map(function ($metric) {
                return [
                    'type' => $metric['metric_type'],
                    'value' => $metric['value'],
                    'unit' => $metric['unit'],
                    'identifier' => $metric['identifier'] ?? null,
                    'metadata' => $metric['metadata'] ?? null,
                ];
            })->toArray(),
            'global_stats' => $this->globalStats,
            'updated_at' => now()->toISOString(),
        ];
    }
}
