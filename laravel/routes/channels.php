<?php

use Illuminate\Support\Facades\Broadcast;

Broadcast::channel('App.Models.User.{id}', function ($user, $id) {
    return (int) $user->id === (int) $id;
});

// Public channel for dashboard real-time updates
Broadcast::channel('dashboard', function () {
    return true; // Public channel, allow all authenticated users
});

// Private channel for global alerts
Broadcast::channel('alerts', function () {
    return true; // Allow all authenticated users to receive alerts
});

// Device-specific channel for real-time updates
Broadcast::channel('device.{deviceId}', function ($user, $deviceId) {
    return true; // Allow all authenticated users to subscribe to device updates
});
