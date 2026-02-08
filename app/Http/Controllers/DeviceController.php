<?php

namespace App\Http\Controllers;

use App\Models\Device;
use App\Models\DeviceGroup;
use App\Models\Metric;
use App\Services\SnmpService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class DeviceController extends Controller
{
    public function __construct(
        private SnmpService $snmpService
    ) {
    }

    public function index(Request $request): Response
    {
        $query = Device::with(['group:id,name,color'])
            ->withCount([
                'alerts as active_alerts_count' => function ($query) {
                    $query->where('is_active', true);
                }
            ]);

        // Search
        if ($search = $request->get('search')) {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('ip_address', 'like', "%{$search}%")
                    ->orWhere('hostname', 'like', "%{$search}%");
            });
        }

        // Filter by status
        if ($status = $request->get('status')) {
            $query->where('status', $status);
        }

        // Filter by group
        if ($groupId = $request->get('group')) {
            $query->where('device_group_id', $groupId);
        }

        $devices = $query->orderBy('name')->paginate(15)->withQueryString();

        $groups = DeviceGroup::orderBy('name')->get(['id', 'name', 'color']);

        return Inertia::render('Devices/Index', [
            'devices' => $devices,
            'groups' => $groups,
            'filters' => $request->only(['search', 'status', 'group']),
        ]);
    }

    public function create(): Response
    {
        $groups = DeviceGroup::orderBy('name')->get(['id', 'name', 'color']);

        return Inertia::render('Devices/Create', [
            'groups' => $groups,
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'hostname' => 'nullable|string|max:255',
            'ip_address' => 'required|ip',
            'snmp_version' => 'required|in:1,2,3',
            'snmp_community' => 'required_unless:snmp_version,3|nullable|string|max:255',
            'snmp_username' => 'required_if:snmp_version,3|nullable|string|max:255',
            'snmp_auth_protocol' => 'nullable|in:MD5,SHA',
            'snmp_auth_password' => 'nullable|string|max:255',
            'snmp_priv_protocol' => 'nullable|in:DES,AES',
            'snmp_priv_password' => 'nullable|string|max:255',
            'snmp_security_level' => 'nullable|in:noAuthNoPriv,authNoPriv,authPriv',
            'snmp_port' => 'nullable|integer|min:1|max:65535',
            'polling_interval' => 'nullable|integer|min:10|max:3600',
            'device_group_id' => 'nullable|exists:device_groups,id',
            'tags' => 'nullable|array',
            'notes' => 'nullable|string',
        ]);

        $validated['user_id'] = auth()->id();
        $validated['status'] = Device::STATUS_UNKNOWN;

        $device = Device::create($validated);

        return redirect()
            ->route('devices.show', $device)
            ->with('success', 'Device created successfully');
    }

    public function show(Device $device): Response
    {
        $device->load(['group:id,name,color', 'alerts', 'customOids']);

        // Get recent metrics (last 24 hours)
        $metrics = Metric::where('device_id', $device->id)
            ->where('collected_at', '>=', now()->subDay())
            ->orderBy('collected_at')
            ->get()
            ->groupBy('metric_type')
            ->map(fn($group) => $group->map(fn($m) => [
                'value' => $m->value,
                'time' => $m->collected_at->format('H:i'),
            ])->values());

        // Get latest values
        $latestMetrics = $device->getLatestMetrics();

        // Recent incidents
        $incidents = $device->incidents()
            ->with('alert:id,name')
            ->orderByDesc('triggered_at')
            ->limit(10)
            ->get();

        return Inertia::render('Devices/Show', [
            'device' => $device,
            'metrics' => $metrics,
            'latestMetrics' => $latestMetrics,
            'incidents' => $incidents,
        ]);
    }

    public function edit(Device $device): Response
    {
        $groups = DeviceGroup::orderBy('name')->get(['id', 'name', 'color']);

        return Inertia::render('Devices/Edit', [
            'device' => $device,
            'groups' => $groups,
        ]);
    }

    public function update(Request $request, Device $device): RedirectResponse
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'hostname' => 'nullable|string|max:255',
            'ip_address' => 'required|ip',
            'snmp_version' => 'required|in:1,2,3',
            'snmp_community' => 'required_unless:snmp_version,3|nullable|string|max:255',
            'snmp_username' => 'required_if:snmp_version,3|nullable|string|max:255',
            'snmp_auth_protocol' => 'nullable|in:MD5,SHA',
            'snmp_auth_password' => 'nullable|string|max:255',
            'snmp_priv_protocol' => 'nullable|in:DES,AES',
            'snmp_priv_password' => 'nullable|string|max:255',
            'snmp_security_level' => 'nullable|in:noAuthNoPriv,authNoPriv,authPriv',
            'snmp_port' => 'nullable|integer|min:1|max:65535',
            'polling_interval' => 'nullable|integer|min:10|max:3600',
            'device_group_id' => 'nullable|exists:device_groups,id',
            'tags' => 'nullable|array',
            'notes' => 'nullable|string',
        ]);

        $device->update($validated);

        return redirect()
            ->route('devices.show', $device)
            ->with('success', 'Device updated successfully');
    }

    public function destroy(Device $device): RedirectResponse
    {
        $device->delete();

        return redirect()
            ->route('devices.index')
            ->with('success', 'Device deleted successfully');
    }

    /**
     * Test SNMP connection for a device
     */
    public function testConnection(Request $request): \Illuminate\Http\JsonResponse
    {
        $validated = $request->validate([
            'ip_address' => 'required|ip',
            'snmp_version' => 'required|in:1,2,3',
            'snmp_community' => 'nullable|string',
            'snmp_username' => 'nullable|string',
            'snmp_auth_protocol' => 'nullable|string',
            'snmp_auth_password' => 'nullable|string',
            'snmp_priv_protocol' => 'nullable|string',
            'snmp_priv_password' => 'nullable|string',
            'snmp_security_level' => 'nullable|string',
            'snmp_port' => 'nullable|integer',
        ]);

        // Create temporary device for testing
        $device = new Device($validated);
        $device->snmp_timeout = 1000000;
        $device->snmp_retries = 2;

        $result = $this->snmpService->testConnection($device);

        if ($result['success']) {
            // Get additional system info
            $sysInfo = $this->snmpService->getSystemInfo($device);
            $result['system_info'] = $sysInfo;
        }

        return response()->json($result);
    }

    /**
     * Trigger manual SNMP poll for a device
     */
    public function poll(Device $device): RedirectResponse
    {
        try {
            $now = now();

            // Collect CPU usage
            $cpuUsage = $this->snmpService->getCpuUsage($device);
            if ($cpuUsage !== null) {
                Metric::create([
                    'device_id' => $device->id,
                    'metric_type' => 'cpu',
                    'value' => $cpuUsage,
                    'unit' => '%',
                    'collected_at' => $now,
                ]);
            }

            // Collect Memory usage
            $memoryUsage = $this->snmpService->getMemoryUsage($device);
            if ($memoryUsage !== null && isset($memoryUsage['percentage'])) {
                Metric::create([
                    'device_id' => $device->id,
                    'metric_type' => 'memory',
                    'value' => round($memoryUsage['percentage'], 2),
                    'unit' => '%',
                    'collected_at' => $now,
                ]);
            }

            // Collect Disk usage
            // Collect Disk usage
            $diskUsage = $this->snmpService->getDiskUsage($device);
            if (!empty($diskUsage)) {
                foreach ($diskUsage as $disk) {
                    Metric::create([
                        'device_id' => $device->id,
                        'metric_type' => 'disk',
                        'value' => round($disk['percentage'], 2),
                        'unit' => '%',
                        'identifier' => $disk['name'],
                        'collected_at' => $now,
                        'metadata' => [
                            'used' => $disk['used'],
                            'total' => $disk['total'],
                        ],
                    ]);
                }
            }

            // Collect Uptime
            $uptime = $this->snmpService->getUptime($device);
            if ($uptime !== null) {
                Metric::create([
                    'device_id' => $device->id,
                    'metric_type' => 'uptime',
                    'value' => $uptime,
                    'unit' => 'seconds',
                    'collected_at' => $now,
                ]);
            }

            // Update device status
            $device->update([
                'status' => Device::STATUS_ONLINE,
                'last_polled_at' => $now,
                'last_successful_poll_at' => $now,
            ]);

            return redirect()
                ->back()
                ->with('success', 'Device polled successfully');

        } catch (\Exception $e) {
            // Update device status to offline on failure
            $device->update([
                'status' => Device::STATUS_OFFLINE,
                'last_polled_at' => now(),
            ]);

            return redirect()
                ->back()
                ->with('error', 'Failed to poll device: ' . $e->getMessage());
        }
    }
}
