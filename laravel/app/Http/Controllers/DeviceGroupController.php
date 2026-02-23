<?php

namespace App\Http\Controllers;

use App\Models\DeviceGroup;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class DeviceGroupController extends Controller
{
    public function index(): Response
    {
        $groups = DeviceGroup::withCount('devices')
            ->orderBy('name')
            ->get();

        return Inertia::render('DeviceGroups/Index', [
            'groups' => $groups,
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'description' => 'nullable|string|max:1000',
            'color' => 'nullable|string|max:7', // Hex color
        ]);

        DeviceGroup::create($validated);

        return redirect()->back()->with('success', 'Device group created successfully');
    }

    public function update(Request $request, DeviceGroup $deviceGroup): RedirectResponse
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'description' => 'nullable|string|max:1000',
            'color' => 'nullable|string|max:7',
        ]);

        $deviceGroup->update($validated);

        return redirect()->back()->with('success', 'Device group updated successfully');
    }

    public function destroy(DeviceGroup $deviceGroup): RedirectResponse
    {
        $deviceGroup->delete();

        return redirect()->back()->with('success', 'Device group deleted successfully');
    }
}
