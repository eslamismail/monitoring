<?php

namespace App\Jobs;

use App\Models\Device;
use App\Services\MetricCollectorService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

class CollectDeviceMetricsJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;
    public int $backoff = 30;
    public int $timeout = 60;

    public function __construct(
        public Device $device
    ) {
        $this->onQueue('metrics');
    }

    public function handle(MetricCollectorService $collector): void
    {
        $collector->collectForDevice($this->device);
    }

    public function failed(\Throwable $exception): void
    {
        $this->device->update([
            'status' => Device::STATUS_OFFLINE,
            'last_polled_at' => now(),
        ]);
    }
}
