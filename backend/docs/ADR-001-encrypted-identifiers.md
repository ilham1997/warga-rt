# ADR-001: Penyimpanan NIK/KK Terenkripsi dan Kebijakan Duplikasi NIK

## Status
Diterima secara sadar — menyimpang dari literal brief, selaras dengan prinsip keamanan dan alur peringatan brief.

## Konteks
- Brief 5.4 menyebut NIK dan nomor KK bertipe `VARCHAR(16)`.
- Brief 7.2 meminta enkripsi data sensitif dan mempertimbangkan enkripsi field NIK/KK dengan pengelolaan key yang benar.
- Brief 4.2 meminta sistem memeriksa duplikasi NIK dan memberi peringatan, bukan menghapus/menggabungkan otomatis.
- Brief 10.2 menyarankan unique constraint NIK per tenant bila kebijakan memastikan satu NIK satu record aktif.

## Keputusan
1. Kolom `nik` dan `kk_number` disimpan sebagai `TEXT` berisi ciphertext Laravel Crypt. Pencarian menggunakan `nik_hash`/`kk_hash` (HMAC-SHA256 dengan APP_KEY) dan `nik_last4`/`kk_last4` untuk tampilan/pencarian 4 digit terakhir. Ini membuat `VARCHAR(16)` tidak mungkin dipakai untuk ciphertext.
2. Unique index `(tenant_id, nik_hash)` dilonggarkan menjadi index biasa. NIK duplikat dalam tenant tetap disimpan, tetapi input manual dan impor menampilkan peringatan; data tidak digabung otomatis. UI menampilkan peringatan, audit mencatat `duplicate_nik_warning`.
3. Nomor KK tetap unik per tenant (hard validation) karena KK adalah induk keluarga; impor tidak menggabungkan baris ke KK yang sudah ada secara otomatis.

## Konsekuensi
- Brief literal `VARCHAR(16)` dan rekomendasi unique NIK tidak terpenuhi; keamanan data at-rest dan alur peringatan duplikasi sesuai brief 4.2/7.2 lebih diprioritaskan.
- APP_KEY wajib dipertahankan; perubahan APP_KEY membuat data NIK/KK tidak dapat didekripsi.
- Jika kebijakan bisnis berubah menjadi NIK wajib unik, diperlukan migrasi pembersihan duplikat dan pengembalian unique index pada `(tenant_id, nik_hash)`.
