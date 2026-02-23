<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

// Schedule the metrics collection command to run every minute
// The command itself checks each device's individual polling_interval
Schedule::command('monitoring:collect')
    ->everyMinute()
    ->withoutOverlapping();
