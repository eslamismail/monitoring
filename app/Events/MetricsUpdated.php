<?php

namespace App\Events;

use App\Models\Device;
use Illuminate\Broadcasting\Channel;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Contracts\Broadcasting\ShouldBroadcast;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

class MetricsUpdated implements ShouldBroadcast
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public function __construct(
        public Device $device,
        public array $metrics
    ) {
    }

    public function broadcastOn(): array
    {
        return [
            new Channel('dashboard'),
            new Channel('device.' . $this->device->id),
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
            'status' => $this->device->status,
            'metrics' => collect($this->metrics)->map(function ($metric) {
                return [
                    'type' => $metric['metric_type'],
                    'value' => $metric['value'],
                    'unit' => $metric['unit'],
                    'identifier' => $metric['identifier'] ?? null,
                ];
            })->toArray(),
            'updated_at' => now()->toISOString(),
        ];
    }
}
