<?php

return [
    'policy_version' => env('PRIVACY_POLICY_VERSION', '1.0'),
    'request_due_days' => (int) env('PRIVACY_REQUEST_DUE_DAYS', 30),
    'incident_notification_email' => env('PRIVACY_INCIDENT_NOTIFICATION_EMAIL'),
    'audit_log_retention_days' => (int) env('AUDIT_LOG_RETENTION_DAYS', 365),
    'resident_retention_days' => (int) env('RESIDENT_RETENTION_DAYS', 1825),
    'letter_retention_days' => (int) env('LETTER_RETENTION_DAYS', 1825),
    'payment_proof_retention_days' => (int) env('PAYMENT_PROOF_RETENTION_DAYS', 1825),
    'social_retention_days' => (int) env('SOCIAL_RETENTION_DAYS', 1825),
];
