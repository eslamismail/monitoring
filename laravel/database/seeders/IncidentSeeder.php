<?php

namespace Database\Seeders;

use App\Models\Alert;
use App\Models\Device;
use App\Models\Incident;
use Illuminate\Database\Seeder;

class IncidentSeeder extends Seeder
{
    /**
     * Seed sample incidents for testing the UI.
     */
    public function run(): void
    {
        $device = Device::first();

        if (!$device) {
            $this->command->error('No device found. Run DeviceSeeder first.');
            return;
        }

        // Create a sample alert first
        $alert = Alert::firstOrCreate(
            ['name' => 'High CPU Usage'],
            [
                'device_id' => $device->id,
                'metric_type' => 'cpu',
                'condition' => '>',
                'threshold' => 80,
                'severity' => 'warning',
                'is_active' => true,
                'description' => 'Alert when CPU usage exceeds 80%',
            ]
        );

        // Create sample incidents
        $incidents = [
            [
                'device_id' => $device->id,
                'alert_id' => $alert->id,
                'message' => 'CPU usage exceeded 80% threshold',
                'severity' => 'warning',
                'status' => Incident::STATUS_OPEN,
                'triggered_at' => now()->subHours(2),
                'triggered_value' => 85.5,
            ],
            [
                'device_id' => $device->id,
                'alert_id' => $alert->id,
                'message' => 'CPU usage spike detected at 92%',
                'severity' => 'critical',
                'status' => Incident::STATUS_ACKNOWLEDGED,
                'triggered_at' => now()->subHours(5),
                'acknowledged_at' => now()->subHours(4),
                'acknowledged_by' => 1,
                'triggered_value' => 92.3,
            ],
            [
                'device_id' => $device->id,
                'alert_id' => $alert->id,
                'message' => 'CPU returned to normal after maintenance',
                'severity' => 'info',
                'status' => Incident::STATUS_RESOLVED,
                'triggered_at' => now()->subDays(1),
                'acknowledged_at' => now()->subDays(1)->addHour(),
                'resolved_at' => now()->subDays(1)->addHours(2),
                'triggered_value' => 75.0,
                'notes' => 'Resolved after scheduled maintenance completed.',
            ],
        ];

        foreach ($incidents as $data) {
            Incident::create($data);
        }

        $this->command->info('Created ' . count($incidents) . ' sample incidents.');
    }
}
