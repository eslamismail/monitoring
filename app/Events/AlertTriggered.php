<?php

namespace App\Events;

use App\Models\Incident;
use Illuminate\Broadcasting\Channel;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcast;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

class AlertTriggered implements ShouldBroadcast
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public function __construct(
        public Incident $incident
    ) {
    }

    public function broadcastOn(): array
    {
        return [
            new PrivateChannel('dashboard'),
            new PrivateChannel('alerts'),
            new PrivateChannel('device.' . $this->incident->device_id),
        ];
    }

    public function broadcastAs(): string
    {
        return 'alert.triggered';
    }

    public function broadcastWith(): array
    {
        return [
            'incident_id' => $this->incident->id,
            'device_id' => $this->incident->device_id,
            'device_name' => $this->incident->device->name,
            'severity' => $this->incident->severity,
            'message' => $this->incident->message,
            'status' => $this->incident->status,
            'triggered_at' => $this->incident->triggered_at->toISOString(),
        ];
    }
}
