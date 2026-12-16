<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Schedule::command('subscriptions:check')->dailyAt('01:00');
Schedule::command('payments:reconcile')->everyFifteenMinutes();
Schedule::command('backup:database')->dailyAt('02:00');
Schedule::command('backup:files')->dailyAt('02:15');
Schedule::command('backup:verify-restore')->monthlyOn(1, '03:30');
Schedule::command('system:check')->dailyAt('04:00');
Schedule::command('privacy:prune')->weeklyOn(1, '03:00');
