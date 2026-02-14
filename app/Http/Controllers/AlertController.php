<?php

namespace App\Http\Controllers;

use App\Models\Alert;
use App\Models\Device;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class AlertController extends Controller
{
    public function index(Request $request): Response
    {
        $query = Alert::with(['device:id,name,ip_address']);

        // Filter by device
        if ($deviceId = $request->get('device')) {
            $query->where('device_id', $deviceId);
        }

        // Filter by severity
        if ($severity = $request->get('severity')) {
            $query->where('severity', $severity);
        }

        // Filter by active status
        if ($request->has('active')) {
            $query->where('is_active', $request->boolean('active'));
        }

        $alerts = $query->orderByDesc('created_at')->paginate(15)->withQueryString();

        $devices = Device::orderBy('name')->get(['id', 'name']);

        return Inertia::render('Alerts/Index', [
            'alerts' => $alerts,
            'devices' => $devices,
            'filters' => $request->only(['device', 'severity', 'active']),
        ]);
    }

    public function create(Request $request): Response
    {
        $devices = Device::orderBy('name')->get(['id', 'name']);

        return Inertia::render('Alerts/Create', [
            'devices' => $devices,
            'selectedDevice' => $request->get('device'),
            'metricTypes' => [
                ['value' => 'cpu', 'label' => 'CPU Usage (%)'],
                ['value' => 'memory', 'label' => 'Memory Usage (%)'],
                ['value' => 'disk', 'label' => 'Disk Usage (%)'],
                ['value' => 'uptime', 'label' => 'Uptime (seconds)'],
            ],
            'operators' => [
                ['value' => 'gt', 'label' => 'Greater than (>)'],
                ['value' => 'gte', 'label' => 'Greater or equal (>=)'],
                ['value' => 'lt', 'label' => 'Less than (<)'],
                ['value' => 'lte', 'label' => 'Less or equal (<=)'],
                ['value' => 'eq', 'label' => 'Equal (=)'],
            ],
            'severities' => [
                ['value' => 'info', 'label' => 'Info', 'color' => 'info'],
                ['value' => 'warning', 'label' => 'Warning', 'color' => 'warning'],
                ['value' => 'critical', 'label' => 'Critical', 'color' => 'error'],
            ],
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'device_id' => 'nullable|exists:devices,id',
            'name' => 'required|string|max:255',
            'metric_type' => 'required|string',
            'identifier' => 'nullable|string|max:255',
            'operator' => 'required|in:gt,gte,lt,lte,eq',
            'threshold' => 'required|numeric',
            'severity' => 'required|in:info,warning,critical',
            'duration' => 'nullable|integer|min:0',
            'is_active' => 'boolean',
        ]);


        Alert::create($validated);

        return redirect()
            ->route('alerts.index')
            ->with('success', 'Alert created successfully');
    }

    public function edit(Alert $alert): Response
    {
        $devices = Device::orderBy('name')->get(['id', 'name']);

        return Inertia::render('Alerts/Edit', [
            'alert' => $alert,
            'devices' => $devices,
            'metricTypes' => [
                ['value' => 'cpu', 'label' => 'CPU Usage (%)'],
                ['value' => 'memory', 'label' => 'Memory Usage (%)'],
                ['value' => 'disk', 'label' => 'Disk Usage (%)'],
                ['value' => 'uptime', 'label' => 'Uptime (seconds)'],
            ],
            'operators' => [
                ['value' => 'gt', 'label' => 'Greater than (>)'],
                ['value' => 'gte', 'label' => 'Greater or equal (>=)'],
                ['value' => 'lt', 'label' => 'Less than (<)'],
                ['value' => 'lte', 'label' => 'Less or equal (<=)'],
                ['value' => 'eq', 'label' => 'Equal (=)'],
            ],
            'severities' => [
                ['value' => 'info', 'label' => 'Info', 'color' => 'info'],
                ['value' => 'warning', 'label' => 'Warning', 'color' => 'warning'],
                ['value' => 'critical', 'label' => 'Critical', 'color' => 'error'],
            ],
        ]);
    }

    public function update(Request $request, Alert $alert): RedirectResponse
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'metric_type' => 'required|string',
            'identifier' => 'nullable|string|max:255',
            'operator' => 'required|in:gt,gte,lt,lte,eq',
            'threshold' => 'required|numeric',
            'severity' => 'required|in:info,warning,critical',
            'duration' => 'nullable|integer|min:0',
            'is_active' => 'boolean',
        ]);

        $alert->update($validated);

        return redirect()
            ->route('alerts.index')
            ->with('success', 'Alert updated successfully');
    }

    public function destroy(Alert $alert): RedirectResponse
    {
        $alert->delete();

        return redirect()
            ->route('alerts.index')
            ->with('success', 'Alert deleted successfully');
    }

    public function toggle(Alert $alert): RedirectResponse
    {
        $alert->update(['is_active' => !$alert->is_active]);

        return back()->with('success', 'Alert ' . ($alert->is_active ? 'enabled' : 'disabled'));
    }
}
