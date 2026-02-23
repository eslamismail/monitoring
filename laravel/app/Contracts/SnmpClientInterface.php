<?php

namespace App\Contracts;

use App\Models\Device;

/**
 * Interface for SNMP transport operations.
 *
 * Abstracts the SNMP library so that metric collectors depend on a contract
 * rather than a concrete implementation. This enables testing with mock
 * SNMP responses and swapping transport libraries without modifying collectors.
 */
interface SnmpClientInterface
{
    /**
     * Get a single OID value from the device.
     *
     * @return mixed The cleaned SNMP value, or null if unavailable.
     */
    public function get(Device $device, string $oid): mixed;

    /**
     * Walk an OID tree on the device.
     *
     * @return array Indexed array of values found under the OID subtree.
     */
    public function walk(Device $device, string $oid): array;

    /**
     * Walk an OID tree and return OIDs as keys.
     *
     * @return array Associative array [oid => value].
     */
    public function realWalk(Device $device, string $oid): array;
}
