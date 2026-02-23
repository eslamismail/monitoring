<?php

namespace Tests\Unit;

use App\Models\Device;
use App\Services\SnmpService;
use FreeDSx\Snmp\Oid;
use FreeDSx\Snmp\SnmpClient;
use FreeDSx\Snmp\SnmpWalk;

use Mockery;
use Ndum\Laravel\Snmp;
use PHPUnit\Framework\TestCase;

class SnmpServiceTest extends TestCase
{
    protected function tearDown(): void
    {
        Mockery::close();
    }

    public function test_get_value()
    {
        $snmpMock = Mockery::mock(Snmp::class);
        $clientMock = Mockery::mock(SnmpClient::class);
        $device = new Device([
            'ip_address' => '192.168.1.1',
            'snmp_community' => 'public',
            'snmp_version' => 'v2c',
        ]);

        $snmpMock->shouldReceive('newClient')
            ->once()
            ->andReturn($clientMock);

        $clientMock->shouldReceive('getValue')
            ->with('1.3.6.1.2.1.1.1.0')
            ->once()
            ->andReturn('Test Device Description');

        $clientMock->shouldReceive('getOptions')
            ->once()
            ->andReturn([]);

        $clientMock->shouldReceive('setOptions')
            ->once();

        $service = new SnmpService($snmpMock);
        $result = $service->get($device, '1.3.6.1.2.1.1.1.0');

        $this->assertEquals('Test Device Description', $result);
    }

    /*
    public function test_walk_values()
    {
        $snmpMock = Mockery::mock(Snmp::class);
        $clientMock = Mockery::mock(SnmpClient::class);
        $walkMock = Mockery::mock(SnmpWalk::class);

        $device = new Device([
            'ip_address' => '192.168.1.1',
            'snmp_community' => 'public',
        ]);

        $snmpMock->shouldReceive('newClient')->andReturn($clientMock);
        $clientMock->shouldReceive('walk')->with('1.3.6.1.2.1.25.3.3.1.2')->andReturn($walkMock);

        // Simulate walking 1 OID
        $walkMock->shouldReceive('hasOids')->andReturn(true, false);

        $oid1 = Mockery::mock(Oid::class);
        $oid1->shouldReceive('getValue')->andReturn(10);

        $walkMock->shouldReceive('next')->andReturn($oid1);

        $service = new SnmpService($snmpMock);
        $results = $service->walk($device, '1.3.6.1.2.1.25.3.3.1.2');

        $this->assertEquals([10], $results);
    }
    */
}
