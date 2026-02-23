<?php

namespace App\Console\Commands;

use App\Jobs\CollectDeviceMetricsJob;
use App\Models\Device;
use Illuminate\Console\Command;

class CollectMetricsCommand extends Command
{
    protected $signature = 'monitoring:collect {--device= : Specific device ID to collect}';
    protected $description = 'Collect SNMP metrics from devices';

    public function handle(): int
    {
        $deviceId = $this->option('device');

        if ($deviceId) {
            $device = Device::find($deviceId);
            info("Collecting metrics for device: {$device->name}");
            if (!$device) {
                $this->error("Device not found: {$deviceId}");
                return 1;
            }
            CollectDeviceMetricsJob::dispatch($device);
            $this->info("Dispatched collection for device: {$device->name}");
            return 0;
        }

        // Get devices due for polling
        $devices = Device::where(function ($query) {
            $query->whereNull('last_polled_at')
                ->orWhereRaw('last_polled_at < DATE_SUB(NOW(), INTERVAL polling_interval SECOND)');
        })->get();

        if ($devices->isEmpty()) {
            $this->info('No devices due for polling');
            return 0;
        }

        $this->info("Dispatching collection for {$devices->count()} devices...");

        foreach ($devices as $device) {
            CollectDeviceMetricsJob::dispatch($device);
            $this->line(" - {$device->name}");
        }

        $this->info('Done!');
        return 0;
    }
}
