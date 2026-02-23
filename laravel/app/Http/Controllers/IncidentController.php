<?php

namespace App\Http\Controllers;

use App\Models\Incident;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class IncidentController extends Controller
{
    public function index(Request $request): Response
    {
        $query = Incident::with(['device:id,name,ip_address', 'alert:id,name', 'acknowledgedByUser:id,name']);

        // Filter by status
        if ($status = $request->get('status')) {
            $query->where('status', $status);
        }

        // Filter by severity
        if ($severity = $request->get('severity')) {
            $query->where('severity', $severity);
        }

        // Filter by device
        if ($deviceId = $request->get('device')) {
            $query->where('device_id', $deviceId);
        }

        $incidents = $query->orderByDesc('triggered_at')->paginate(20)->withQueryString();

        return Inertia::render('Incidents/Index', [
            'incidents' => $incidents,
            'filters' => $request->only(['status', 'severity', 'device']),
            'stats' => [
                'open' => Incident::where('status', Incident::STATUS_OPEN)->count(),
                'acknowledged' => Incident::where('status', Incident::STATUS_ACKNOWLEDGED)->count(),
                'resolved_today' => Incident::where('status', Incident::STATUS_RESOLVED)
                    ->whereDate('resolved_at', today())
                    ->count(),
            ],
        ]);
    }

    public function show(Incident $incident): Response
    {
        $incident->load([
            'device:id,name,ip_address,status',
            'alert',
            'acknowledgedByUser:id,name',
        ]);

        return Inertia::render('Incidents/Show', [
            'incident' => $incident,
        ]);
    }

    public function acknowledge(Incident $incident): RedirectResponse
    {
        if ($incident->status !== Incident::STATUS_OPEN) {
            return back()->with('error', 'Can only acknowledge open incidents');
        }

        $incident->acknowledge(auth()->user());

        return back()->with('success', 'Incident acknowledged');
    }

    public function resolve(Request $request, Incident $incident): RedirectResponse
    {
        if ($incident->status === Incident::STATUS_RESOLVED) {
            return back()->with('error', 'Incident is already resolved');
        }

        $notes = $request->input('notes');
        if ($notes) {
            $incident->notes = $notes;
        }

        $incident->resolve();

        return back()->with('success', 'Incident resolved');
    }

    public function bulkAcknowledge(Request $request): RedirectResponse
    {
        $ids = $request->validate(['ids' => 'required|array'])['ids'];

        Incident::whereIn('id', $ids)
            ->where('status', Incident::STATUS_OPEN)
            ->update([
                'status' => Incident::STATUS_ACKNOWLEDGED,
                'acknowledged_at' => now(),
                'acknowledged_by' => auth()->id(),
            ]);

        return back()->with('success', 'Incidents acknowledged');
    }

    public function bulkResolve(Request $request): RedirectResponse
    {
        $ids = $request->validate(['ids' => 'required|array'])['ids'];

        Incident::whereIn('id', $ids)
            ->whereIn('status', [Incident::STATUS_OPEN, Incident::STATUS_ACKNOWLEDGED])
            ->update([
                'status' => Incident::STATUS_RESOLVED,
                'resolved_at' => now(),
            ]);

        return back()->with('success', 'Incidents resolved');
    }
}
