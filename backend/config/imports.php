<?php

return [
    'batch_size' => max(1, (int) env('IMPORT_BATCH_SIZE', 100)),
];
