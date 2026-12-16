<?php

return [
    'backup_stale_hours' => (int) env('BACKUP_STALE_HOURS', 30),
    'disk_free_min_mb' => (int) env('DISK_FREE_MIN_MB', 200),
    'alert_email' => env('MONITORING_ALERT_EMAIL'),
    'alert_webhook_url' => env('MONITORING_ALERT_WEBHOOK'),
];
