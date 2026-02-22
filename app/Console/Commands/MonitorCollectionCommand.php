<?php

namespace App\Console\Commands;

use App\Jobs\MonitorDeviceJob;
use App\Models\Device;
use Illuminate\Console\Command;

class MonitorCollectionCommand extends Command
{
    protected $signature = 'monitoring:monitor {--device= : Specific device ID to monitor}';
    protected $description = 'Dispatch on-demand metric collection for devices (used on page load & Poll Now)';

    public function handle(): int
    {
        $deviceId = $this->option('device');

        if ($deviceId) {
            $device = Device::find($deviceId);

            if (!$device) {
                $this->error("Device not found: {$deviceId}");
                return 1;
            }

            MonitorDeviceJob::dispatch($device);
            $this->info("Dispatched monitor job for device: {$device->name}");
            return 0;
        }

        // Dispatch for ALL active devices (not gated by polling interval)
        $devices = Device::all();

        if ($devices->isEmpty()) {
            $this->info('No devices found');
            return 0;
        }

        $this->info("Dispatching monitor jobs for {$devices->count()} devices...");

        foreach ($devices as $device) {
            MonitorDeviceJob::dispatch($device);
            $this->line(" - {$device->name}");
        }

        $this->info('Done!');
        return 0;
    }
}
