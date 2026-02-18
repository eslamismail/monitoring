<?php

namespace Database\Factories;

use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends \Illuminate\Database\Eloquent\Factories\Factory<\App\Models\Device>
 */
class DeviceFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'name' => $this->faker->domainWord(),
            'hostname' => $this->faker->domainName(),
            'ip_address' => $this->faker->ipv4(),
            'snmp_version' => 2,
            'snmp_community' => 'public',
            'snmp_port' => 161,
            'snmp_timeout' => 2,
            'snmp_retries' => 1,
            'polling_interval' => 60,
            'status' => 'online',
            'user_id' => \App\Models\User::factory(),
        ];
    }
}
