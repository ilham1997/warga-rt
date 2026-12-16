# WargaRT — Operasional, Backup, dan Disaster Recovery

## Proses produksi

Jalankan proses berikut di server (konfigurasi Supervisor tersedia di `deploy/supervisor/`; untuk Windows gunakan `deploy/windows/start-worker.ps1` dan `start-scheduler.ps1`):

1. Web server (Nginx/Apache) melayani `frontend/dist` pada root domain dan meneruskan `/api/*` ke `backend/public` (contoh konfigurasi single domain: `deploy/nginx/warga.misudev.my.id.conf`).
2. Queue worker: `php artisan queue:work --sleep=3 --tries=3 --timeout=600` (minimal 2 proses). Impor data warga/KK/desil/PKH diproses per batch (`IMPORT_BATCH_SIZE`, default 100) dengan progress dan retry otomatis sampai 3 kali.
3. Scheduler: `php artisan schedule:work` atau cron `* * * * * php /path/backend/artisan schedule:run`.
4. Pastikan `APP_ENV=production`, `APP_DEBUG=false`, `FORCE_HTTPS=true`, `APP_KEY` tidak berubah setelah data terenkripsi dibuat.

## Email

Isi kredensial SMTP produksi pada `.env` (`MAIL_MAILER=smtp`, `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_FROM_ADDRESS`). Pada lingkungan lokal, `MAIL_MAILER=log` hanya menulis email ke log; tautan undangan tetap ditampilkan di UI.

## Payment gateway

- Konfigurasi provider (Midtrans/Xendit), merchant ID, server key, dan webhook token dilakukan di menu Pengaturan Platform.
- Endpoint webhook publik: `POST /api/v1/payments/webhook/{provider}`.
- Midtrans: verifikasi signature SHA-512 `order_id + status_code + gross_amount + server_key`.
- Xendit: verifikasi header `x-callback-token`.
- Aktivasi order idempoten; status `settlement/capture` atau `PAID/SETTLED` mengaktifkan order satu kali.
- Refund/chargeback/partial refund diperbarui ke status `refunded`/`partially_refunded` dan diaudit.
- Rekonsiliasi otomatis berjalan tiap 15 menit: `php artisan payments:reconcile` mengecek pembayaran pending ke status provider (dengan retry/backoff saat checkout).
- Jika gateway nonaktif/manual, tenant mengunggah bukti transfer dari halaman Langganan dan superadmin memverifikasi lewat menu Order.

## Backup harian

- `php artisan backup:database` — dump MySQL, enkripsi (Laravel Crypt + gzip), simpan di `storage/app/backups`, salin ke disk `BACKUP_OFFSITE_DISK` (disarankan S3/object storage; fallback lokal `offsite`).
- `php artisan backup:files` — arsip ZIP terenkripsi untuk `storage/app/private` dan `storage/app/public` (logo privat, bukti pembayaran, bukti order, lampiran).
- Retensi lokal dan offsite mengikuti `BACKUP_RETENTION_DAYS` (default 14 hari).
- Kedua command dijadwalkan harian oleh scheduler.

## Verifikasi dan pemulihan (Disaster Recovery)

1. Uji restore bulanan otomatis: `php artisan backup:verify-restore` (dijadwalkan tanggal 1 pukul 03:30). Command membuat backup baru, memulihkannya ke database sementara, memverifikasi jumlah tabel/migrasi, lalu menghapus database sementara.
2. Restore database produksi:
   - Hentikan queue worker dan aplikasi tulis.
   - Siapkan database MySQL kosong dengan nama yang sama.
   - `php artisan backup:restore storage/app/backups/wargart-YYYYMMDD-HHMMSS.sql.gz.enc --force`.
   - Restore berkas: `php artisan backup:restore-files storage/app/backups/wargart-files-YYYYMMDD-HHMMSS.zip.gz.enc --force`.
   - Jalankan `php artisan migrate --force` bila ada migrasi lebih baru, lalu `php artisan system:check`.
   - Nyalakan kembali queue worker dan lakukan smoke test login, data warga, iuran, dan undangan.
3. Jika backup lokal rusak, ambil salinan dari disk offsite/S3 dengan nama file yang sama, lalu ulangi langkah restore.

## Monitoring

- `GET /api/v1/health` — status ringkas publik (`ok`/`degraded`).
- `GET /api/v1/platform/health` — detail database, backlog queue, umur backup, dan ruang disk (khusus platform).
- `php artisan system:check` dijadwalkan harian; status `degraded` ditulis ke log aplikasi, dikirim ke `MONITORING_ALERT_EMAIL` dan/atau POST ke `MONITORING_ALERT_WEBHOOK` (mis. Slack/uptime monitor).
- Ambang batas dapat diatur lewat `BACKUP_STALE_HOURS` dan `DISK_FREE_MIN_MB`.

## Retensi dan privasi

- `php artisan privacy:prune` dijadwalkan mingguan: menghapus audit/token kedaluwarsa, menganonimkan warga pindah/meninggal, menghapus surat, bukti pembayaran, dan data sosial melewati retensi.
- Permintaan hak subjek data (akses/koreksi/penghapusan/keberatan/penarikan persetujuan) memiliki tenggat (`PRIVACY_REQUEST_DUE_DAYS`, default 30 hari), verifikasi identitas sebelum selesai, register insiden dengan notifikasi email ke pengurus/admin platform (`PRIVACY_INCIDENT_NOTIFICATION_EMAIL` sebagai penerima tambahan), serta unggah dokumen bukti hukum/DPA.
- Perubahan `PRIVACY_POLICY_VERSION` memicu banner re-consent bagi pengguna yang belum menyetujui versi terbaru; akun lama dibackfill persetujuannya saat migrasi.
- Lihat juga `docs/ADR-001-encrypted-identifiers.md` untuk keputusan enkripsi NIK/KK dan kebijakan peringatan duplikasi NIK.
