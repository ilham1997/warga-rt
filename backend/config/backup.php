<?php

return [
    'retention_days' => (int) env('BACKUP_RETENTION_DAYS', 14),
    'path' => env('BACKUP_PATH', storage_path('app/backups')),
    'mysqldump_path' => env('MYSQLDUMP_PATH', 'mysqldump'),
    'mysql_path' => env('MYSQL_PATH', 'mysql'),
    'offsite_disk' => env('BACKUP_OFFSITE_DISK', 'offsite'),
    'offsite_prefix' => env('BACKUP_OFFSITE_PREFIX', 'wargart-backups'),
    'files_paths' => ['private', 'public'],
];
