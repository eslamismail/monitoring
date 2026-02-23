<?php

namespace App\Http\Controllers;

use App\Models\Alert;
use App\Models\Device;
use App\Http\Requests\StoreAlertRequest;
use App\Http\Requests\UpdateAlertRequest;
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

        return Inertia::render('Alerts/Create', array_merge(
            ['devices' => $devices, 'selectedDevice' => $request->get('device')],
            $this->getFormDropdowns(),
        ));
    }

    public function store(StoreAlertRequest $request): RedirectResponse
    {
        Alert::create($request->validated());

        return redirect()
            ->route('alerts.index')
            ->with('success', 'Alert created successfully');
    }

    public function edit(Alert $alert): Response
    {
        $devices = Device::orderBy('name')->get(['id', 'name']);

        return Inertia::render('Alerts/Edit', array_merge(
            ['alert' => $alert, 'devices' => $devices],
            $this->getFormDropdowns(),
        ));
    }

    public function update(UpdateAlertRequest $request, Alert $alert): RedirectResponse
    {
        $alert->update($request->validated());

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

    /**
     * Get common dropdown data for alert create/edit forms.
     */
    private function getFormDropdowns(): array
    {
        return [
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
        ];
    }
}
