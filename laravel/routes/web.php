<?php

use App\Http\Controllers\ProfileController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\DeviceController;
use App\Http\Controllers\DeviceProcessController;
use App\Http\Controllers\DeviceGroupController;
use App\Http\Controllers\AlertController;
use App\Http\Controllers\IncidentController;
use App\Models\Device;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Broadcast;
use Inertia\Inertia;
use Illuminate\Foundation\Application;


Route::get('/', function () {
    return Inertia::render('Welcome', [
        'canLogin' => Route::has('login'),
        'canRegister' => Route::has('register'),
        'laravelVersion' => Application::VERSION,
        'phpVersion' => PHP_VERSION,
    ]);
});

Broadcast::routes(['middleware' => ['web']]);

Route::middleware(['auth', 'verified'])->group(function () {
    // Dashboard
    Route::get('/dashboard', [DashboardController::class, 'index'])->name('dashboard');

    // Devices
    Route::resource('devices', DeviceController::class);
    Route::post('/devices/{device}/poll', [DeviceController::class, 'poll'])->name('devices.poll');
    Route::post('/devices/test-connection', [DeviceController::class, 'testConnection'])->name('devices.test-connection');
    Route::get('/devices/{device}/processes', [DeviceProcessController::class, 'index'])->name('devices.processes');

    // Device Groups
    Route::resource('device-groups', DeviceGroupController::class);

    // Alerts
    Route::resource('alerts', AlertController::class)->except(['show']);
    Route::post('/alerts/{alert}/toggle', [AlertController::class, 'toggle'])->name('alerts.toggle');

    // Incidents
    Route::get('/incidents', [IncidentController::class, 'index'])->name('incidents.index');
    Route::get('/incidents/{incident}', [IncidentController::class, 'show'])->name('incidents.show');
    Route::post('/incidents/{incident}/acknowledge', [IncidentController::class, 'acknowledge'])->name('incidents.acknowledge');
    Route::post('/incidents/{incident}/resolve', [IncidentController::class, 'resolve'])->name('incidents.resolve');
    Route::post('/incidents/bulk-acknowledge', [IncidentController::class, 'bulkAcknowledge'])->name('incidents.bulk-acknowledge');
    Route::post('/incidents/bulk-resolve', [IncidentController::class, 'bulkResolve'])->name('incidents.bulk-resolve');

    // Profile
    Route::get('/profile', [ProfileController::class, 'edit'])->name('profile.edit');
    Route::patch('/profile', [ProfileController::class, 'update'])->name('profile.update');
    Route::delete('/profile', [ProfileController::class, 'destroy'])->name('profile.destroy');

    // Admin Routes
    Route::middleware(['role:admin'])->group(function () {
        Route::resource('users', \App\Http\Controllers\UserController::class);
    });
});

require __DIR__ . '/auth.php';