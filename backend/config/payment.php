<?php

return [
    'sandbox' => (bool) env('PAYMENT_GATEWAY_SANDBOX', true),
    'midtrans_snap_url' => env(
        'MIDTRANS_SNAP_URL',
        env('PAYMENT_GATEWAY_SANDBOX', true)
            ? 'https://app.sandbox.midtrans.com/snap/v1/transactions'
            : 'https://app.midtrans.com/snap/v1/transactions',
    ),
    'midtrans_status_url' => env(
        'MIDTRANS_STATUS_URL',
        env('PAYMENT_GATEWAY_SANDBOX', true)
            ? 'https://api.sandbox.midtrans.com/v2'
            : 'https://api.midtrans.com/v2',
    ),
    'xendit_invoice_url' => env('XENDIT_INVOICE_URL', 'https://api.xendit.co/v2/invoices'),
];
