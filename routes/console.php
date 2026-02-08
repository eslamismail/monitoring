<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

// Schedule the metrics collection command to run every minute
// The command itself checks each device's individual polling_interval
Schedule::command('monitoring:collect')->everyMinute()->withoutOverlapping();

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('seed:incidents', function () {
    $device = \App\Models\Device::first();

    if (!$device) {
        $this->error('No device found!');
        return;
    }

    // Create alert
    $alert = \App\Models\Alert::updateOrCreate(
        ['name' => 'High CPU Usage'],
        [
            'device_id' => $device->id,
            'metric_type' => 'cpu',
            'operator' => 'gt',
            'threshold' => 80,
            'severity' => 'warning',
            'is_active' => true,
        ]
    );

    $this->info("Alert created: {$alert->name}");

    // Create incidents
    \App\Models\Incident::create([
        'device_id' => $device->id,
        'alert_id' => $alert->id,
        'message' => 'CPU usage exceeded 80% threshold',
        'severity' => 'warning',
        'status' => 'open',
        'triggered_at' => now()->subHours(2),
        'triggered_value' => 85.5,
    ]);

    \App\Models\Incident::create([
        'device_id' => $device->id,
        'alert_id' => $alert->id,
        'message' => 'Critical CPU spike at 92%',
        'severity' => 'critical',
        'status' => 'acknowledged',
        'triggered_at' => now()->subHours(5),
        'acknowledged_at' => now()->subHours(4),
        'acknowledged_by' => 1,
        'triggered_value' => 92.3,
    ]);

    \App\Models\Incident::create([
        'device_id' => $device->id,
        'alert_id' => $alert->id,
        'message' => 'CPU returned to normal levels',
        'severity' => 'info',
        'status' => 'resolved',
        'triggered_at' => now()->subDays(1),
        'acknowledged_at' => now()->subDays(1)->addHour(),
        'resolved_at' => now()->subDays(1)->addHours(2),
        'triggered_value' => 75.0,
        'notes' => 'Resolved after maintenance.',
    ]);

    $this->info('Created 3 sample incidents!');
})->purpose('Create sample incidents for testing');
