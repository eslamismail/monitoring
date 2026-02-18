<?php

namespace Tests\Feature;

use App\Models\Device;
use App\Models\Metric;
use App\Services\MetricCollectorService;
use App\Services\SnmpService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Mockery;
use Tests\TestCase;

class GpuMetricTest extends TestCase
{
    use RefreshDatabase;

    protected function tearDown(): void
    {
        Mockery::close();
        parent::tearDown();
    }

    public function test_gpu_metric_is_collected_if_oid_present()
    {
        // Create a device with GPU OID
        $device = Device::factory()->create([
            'ip_address' => '127.0.0.1',
            'snmp_community' => 'public',
            'gpu_oid' => '.1.3.6.1.4.1.1234.5.6',
            'polling_interval' => 60,
        ]);

        // Mock SnmpService
        $snmpServiceMock = Mockery::mock(SnmpService::class);

        // Setup expected calls
        $snmpServiceMock->shouldReceive('getCpuUsage')->andReturn(10.5);
        $snmpServiceMock->shouldReceive('getMemoryUsage')->andReturn([
            'percentage' => 45.2,
            'used' => 4096000,
            'total' => 8192000,
        ]);
        $snmpServiceMock->shouldReceive('getDiskUsage')->andReturn([]);
        $snmpServiceMock->shouldReceive('getNetworkStats')->andReturn([]);
        $snmpServiceMock->shouldReceive('getUptime')->andReturn(12345);
        $snmpServiceMock->shouldReceive('getProcesses')->andReturn([]);

        // The important part: Expect getGpuUsage call
        $snmpServiceMock->shouldReceive('getGpuUsage')
            ->once()
            ->with(Mockery::on(function ($arg) use ($device) {
                return $arg->id === $device->id;
            }))
            ->andReturn(75.5);

        // Swap the SnmpService in the container
        $this->app->instance(SnmpService::class, $snmpServiceMock);

        // Resolve MetricCollectorService
        $collector = $this->app->make(MetricCollectorService::class);

        // Run collection
        $collector->collectForDevice($device);

        // Verify metrics in database
        $this->assertDatabaseHas('metrics', [
            'device_id' => $device->id,
            'metric_type' => Metric::TYPE_GPU,
            'value' => 75.5,
        ]);
    }

    public function test_gpu_metric_is_not_collected_if_oid_missing()
    {
        // Create a device without GPU OID
        $device = Device::factory()->create([
            'ip_address' => '127.0.0.1',
            'snmp_community' => 'public',
            'gpu_oid' => null,
            'polling_interval' => 60,
        ]);

        // Mock SnmpService
        $snmpServiceMock = Mockery::mock(SnmpService::class);

        // Setup expected calls
        $snmpServiceMock->shouldReceive('getCpuUsage')->andReturn(10.5);
        $snmpServiceMock->shouldReceive('getMemoryUsage')->andReturn([
            'percentage' => 45.2,
            'used' => 4096000,
            'total' => 8192000,
        ]);
        $snmpServiceMock->shouldReceive('getDiskUsage')->andReturn([]);
        $snmpServiceMock->shouldReceive('getNetworkStats')->andReturn([]);
        $snmpServiceMock->shouldReceive('getUptime')->andReturn(12345);
        $snmpServiceMock->shouldReceive('getProcesses')->andReturn([]);

        // getGpuUsage might still be called by valid code, but should verify it handles empty OID internally or returns null
        // In my implementation, getGpuUsage handles the check, so SnmpService::getGpuUsage WILL be called.
        // Wait, MetricCollectorService calls getGpuUsage unconditionally?
        // Let's check MetricCollectorService: 
        // $gpu = $this->snmpService->getGpuUsage($device);
        // Yes.
        // And SnmpService::getGpuUsage checks if empty($device->gpu_oid).

        $snmpServiceMock->shouldReceive('getGpuUsage')
            ->once()
            ->andReturn(null);

        // Swap the SnmpService in the container
        $this->app->instance(SnmpService::class, $snmpServiceMock);

        // Resolve MetricCollectorService
        $collector = $this->app->make(MetricCollectorService::class);

        // Run collection
        $collector->collectForDevice($device);

        // Verify NO GPU metrics in database
        $this->assertDatabaseMissing('metrics', [
            'device_id' => $device->id,
            'metric_type' => Metric::TYPE_GPU,
        ]);
    }
}
