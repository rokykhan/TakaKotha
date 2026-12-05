<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Delete expired generated PDF reports every hour
Schedule::command('reports:cleanup')->hourly()->withoutOverlapping();

// Permanently purge accounts soft-deleted past the 30-day recovery period
Schedule::command('accounts:purge-deleted --days=30')->dailyAt('03:00')->withoutOverlapping();

// Process due recurring income/expense transactions every morning
Schedule::command('recurring:process')->dailyAt('00:05')->timezone((string) config('app.display_timezone', 'Asia/Dhaka'))->withoutOverlapping();
