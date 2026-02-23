<?php

namespace App\Http\Controllers;

use App\Models\Device;
use App\Services\SnmpService;
use Illuminate\Http\JsonResponse;

class DeviceProcessController extends Controller
{
    public function __construct(
        private SnmpService $snmpService
    ) {
    }

    /**
     * Get running processes for a device
     */
    public function index(Device $device): JsonResponse
    {
        $processes = $this->snmpService->getProcesses($device);

        return response()->json([
            'data' => $processes,
            'count' => count($processes),
            'timestamp' => now()->toIso8601String(),
        ]);
    }
}
