<?php

namespace Database\Seeders;

use App\Models\Device;
use App\Models\User;
use Illuminate\Database\Seeder;

class DeviceSeeder extends Seeder
{
    /**
     * Seed the application's database with a localhost device.
     */
    public function run(): void
    {
        $user = User::first();

        Device::updateOrCreate(
            ['ip_address' => '127.0.0.1'],
            [
                'name' => 'Localhost Server',
                'hostname' => 'localhost',
                'ip_address' => '127.0.0.1',
                'snmp_version' => Device::SNMP_V2C,
                'snmp_community' => 'public',
                'snmp_port' => 161,
                'snmp_timeout' => 5,
                'snmp_retries' => 3,
                'polling_interval' => 60,
                'status' => Device::STATUS_UNKNOWN,
                'notes' => 'Local development server',
                'user_id' => $user?->id,
            ]
        );

        Device::updateOrCreate(
            ['ip_address' => '192.168.131.136'],
            [
                'name' => 'Washer App Server',
                'hostname' => 'Washer App',
                'ip_address' => '192.168.131.136',
                'snmp_version' => Device::SNMP_V2C,
                'snmp_community' => 'public',
                'snmp_port' => 161,
                'snmp_timeout' => 5,
                'snmp_retries' => 3,
                'polling_interval' => 60,
                'status' => Device::STATUS_UNKNOWN,
                'notes' => 'Local development server',
                'user_id' => $user?->id,
            ]
        );
    }
}
