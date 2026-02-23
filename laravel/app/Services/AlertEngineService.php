<?php

namespace App\Services;

use App\Models\Device;
use App\Models\Alert;
use App\Models\Incident;
use App\Events\AlertTriggered;
use Illuminate\Support\Facades\Log;

class AlertEngineService
{
    /**
     * Evaluate all active alerts for a device against new metrics
     */
    public function evaluateDevice(Device $device, array $metrics): array
    {
        $triggeredAlerts = [];
        // Fetch both device-specific and global (null device_id) alerts
        $alerts = Alert::where(function ($query) use ($device) {
            $query->where('device_id', $device->id)
                ->orWhereNull('device_id');
        })->where('is_active', true)->get();

        // Convert metrics array to keyed format for easy lookup
        $metricValues = [];
        foreach ($metrics as $metric) {
            $key = $metric['metric_type'];
            if (isset($metric['identifier'])) {
                $key .= ':' . $metric['identifier'];
            }
            $metricValues[$key] = $metric['value'];
        }

        foreach ($alerts as $alert) {
            if ($alert->identifier) {
                // Exact match required if alert has identifier
                $key = $alert->metric_type . ':' . $alert->identifier;
                if (isset($metricValues[$key])) {
                    $this->checkAlert($alert, $metricValues[$key], $triggeredAlerts, $device);
                }
            } else {
                // Wildcard match: check all metrics of this type
                foreach ($metricValues as $metricKey => $value) {
                    if (str_starts_with($metricKey, $alert->metric_type)) {
                        $this->checkAlert($alert, $value, $triggeredAlerts, $device);
                    }
                }
            }
        }



        // Update device status based on incidents
        $this->updateDeviceStatus($device);

        return $triggeredAlerts;
    }

    private function checkAlert(Alert $alert, float $value, array &$triggeredAlerts, Device $device): void
    {
        $isTriggered = $alert->evaluate($value);

        if ($isTriggered) {
            // Check if there's already an open incident for this alert AND this specific device
            $existingIncident = Incident::where('alert_id', $alert->id)
                ->where('device_id', $device->id)
                ->whereIn('status', [Incident::STATUS_OPEN, Incident::STATUS_ACKNOWLEDGED])
                ->first();

            if (!$existingIncident) {
                $incident = $this->createIncident($alert, $value, $device);
                $triggeredAlerts[] = [
                    'alert' => $alert,
                    'incident' => $incident,
                    'value' => $value,
                ];
            }
        } else {
            // Auto-resolve open incidents for this alert and device if value is back to normal
            $this->autoResolveIncidentsForDevice($alert, $device);
        }
    }

    /**
     * Create a new incident for a triggered alert
     */
    public function createIncident(Alert $alert, float $triggeredValue, Device $device): Incident
    {
        $message = $this->buildIncidentMessage($alert, $triggeredValue);

        $incident = Incident::create([
            'alert_id' => $alert->id,
            'device_id' => $device->id,
            'status' => Incident::STATUS_OPEN,
            'severity' => $alert->severity,
            'message' => $message,
            'triggered_value' => $triggeredValue,
            'triggered_at' => now(),
        ]);

        Log::info('Alert triggered', [
            'alert_id' => $alert->id,
            'device_id' => $device->id,
            'incident_id' => $incident->id,
            'value' => $triggeredValue,
        ]);

        // Broadcast the alert
        event(new AlertTriggered($incident));

        return $incident;
    }

    /**
     * Auto-resolve incidents when condition clears for a specific device
     */
    private function autoResolveIncidentsForDevice(Alert $alert, Device $device): void
    {
        Incident::where('alert_id', $alert->id)
            ->where('device_id', $device->id)
            ->whereIn('status', [Incident::STATUS_OPEN, Incident::STATUS_ACKNOWLEDGED])
            ->update([
                'status' => Incident::STATUS_RESOLVED,
                'resolved_at' => now(),
                'notes' => 'Auto-resolved: condition cleared',
            ]);
    }

    /**
     * Update device status based on active incidents
     */
    private function updateDeviceStatus(Device $device): void
    {
        $hasCritical = Incident::where('device_id', $device->id)
            ->where('severity', Alert::SEVERITY_CRITICAL)
            ->active()
            ->exists();

        $hasWarning = Incident::where('device_id', $device->id)
            ->where('severity', Alert::SEVERITY_WARNING)
            ->active()
            ->exists();

        if ($hasCritical) {
            $device->update(['status' => Device::STATUS_CRITICAL]);
        } elseif ($hasWarning) {
            $device->update(['status' => Device::STATUS_WARNING]);
        } elseif ($device->status !== Device::STATUS_OFFLINE) {
            $device->update(['status' => Device::STATUS_ONLINE]);
        }
    }

    /**
     * Build human-readable incident message
     */
    private function buildIncidentMessage(Alert $alert, float $value): string
    {
        $operatorText = match ($alert->operator) {
            Alert::OPERATOR_GT => 'exceeded',
            Alert::OPERATOR_GTE => 'reached or exceeded',
            Alert::OPERATOR_LT => 'dropped below',
            Alert::OPERATOR_LTE => 'is at or below',
            Alert::OPERATOR_EQ => 'equals',
            default => 'triggered',
        };

        $metricName = ucfirst(str_replace('_', ' ', $alert->metric_type));
        $identifier = $alert->identifier ? " ({$alert->identifier})" : '';

        return sprintf(
            '%s%s %s threshold: current value %.2f, threshold %.2f',
            $metricName,
            $identifier,
            $operatorText,
            $value,
            $alert->threshold
        );
    }

    /**
     * Get active incidents summary
     */
    public function getActiveIncidentsSummary(): array
    {
        return Incident::active()
            ->with(['device:id,name', 'alert:id,name,severity'])
            ->orderBy('triggered_at', 'desc')
            ->limit(10)
            ->get()
            ->map(function ($incident) {
                return [
                    'id' => $incident->id,
                    'device_name' => $incident->device->name,
                    'message' => $incident->message,
                    'severity' => $incident->severity,
                    'status' => $incident->status,
                    'triggered_at' => $incident->triggered_at->diffForHumans(),
                    'duration' => $incident->formatted_duration,
                ];
            })
            ->toArray();
    }
}
