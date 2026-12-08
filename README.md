# Karang Taruna Finance

Aplikasi web untuk pencatatan keuangan Karang Taruna: iuran anggota, transaksi Danusan, pengeluaran, pemasukan lainnya, laporan, dan persetujuan transaksi.

## Menjalankan aplikasi

Persyaratan: Node.js dan npm.

```powershell
npm install
Copy-Item .env.example .env.local
```

Isi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_PUBLISHABLE_KEY` di `.env.local` dengan konfigurasi project Supabase yang digunakan. Jangan memasukkan service-role key atau kredensial rahasia ke variabel `VITE_*`; nilainya dikirim ke browser.

```powershell
npm run dev
```

Buka alamat lokal yang ditampilkan Vite (biasanya `http://localhost:5173`). Untuk memeriksa hasil production build secara lokal:

```powershell
npm run build
npm run preview
```

## Pengembangan

```powershell
npm test
npm run lint
npm run build
```

Tes unit menggunakan runner bawaan Node.js (`node:test`), sehingga tidak memerlukan framework test tambahan.

## Supabase

Aplikasi menggunakan Supabase Auth, database, Storage, dan Edge Functions. Perubahan schema yang tersedia berada di `supabase/migrations/`; tinjau migrasi dan target project sebelum menerapkannya. Jangan jalankan migrasi terhadap project production tanpa persetujuan dan proses rilis yang sesuai.

Migrasi yang disertakan membatasi upload bukti hingga 2 MiB dan menambahkan dukungan role Member serta laporan data. Pendaftaran Member menghubungkan akun baru ke satu anggota aktif berdasarkan nama, mencegah satu anggota ditautkan ke beberapa akun, dan mempertahankan role akun lama yang sudah ditetapkan. Migrasi juga menambahkan `data_reports` beserta kebijakannya. Tinjau SQL dan kondisi project sebelum menerapkan migrasi; file migrasi tidak mengubah schema hanya dengan menjalankan aplikasi.

Fitur profil organisasi memakai tabel `organization_profiles` dan `organization_officers`. Karena repository tidak memiliki tabel kegiatan, migrasi organisasi menambahkan sumber kegiatan minimum `organization_activities` dan `organization_committee_assignments`. Seluruh tabel baru memakai RLS: semua role yang sudah ditetapkan dapat membaca, sedangkan Bendahara dan Pengurus dapat mengelola. Upload logo memakai bucket Storage khusus dengan batas 2 MiB. Migrasi bersifat aditif dan tidak mengubah tabel maupun approval keuangan yang sudah ada; tinjau migration `20261113133700_organization_profile_structure_committees.sql` sebelum menerapkannya pada project testing.

Fungsi AI `ai-assistant` dan `scan-receipt` memakai konfigurasi server-side berikut:

- `GEMINI_API_KEY`: API key yang disimpan sebagai Supabase secret, bukan di frontend atau repository.
- `GEMINI_MODEL`: nama model Gemini yang valid dan dapat diganti melalui environment. Pilih dan verifikasi model yang tersedia untuk akun/API yang digunakan.

Untuk menjalankan Edge Functions lokal, buat file env lokal yang tidak di-commit (misalnya `supabase/.env.local`) berdasarkan `supabase/.env.example`, lalu jalankan Supabase CLI:

```powershell
npx supabase start
npx supabase functions serve --env-file supabase/.env.local
```

Untuk deployment functions yang disengaja, atur secrets pada project target dan deploy hanya function yang diperlukan:

```powershell
npx supabase secrets set --env-file supabase/.env.local
npx supabase functions deploy ai-assistant
npx supabase functions deploy scan-receipt
```

Jangan menyimpan API key di file yang dilacak Git, dan jangan mengirimkannya ke variabel `VITE_*`.

## Catatan fitur

- Pengeluaran baru berstatus menunggu persetujuan dan baru dihitung setelah diverifikasi.
- Bukti transaksi dibatasi hingga 2 MiB.
- Akun Member hanya dapat melihat data dan mengirim laporan kesalahan; aksi tulis transaksi mengikuti role yang diberikan oleh Supabase.
- Metadata lokal Supabase CLI pada `supabase/.temp/` diabaikan oleh Git.

## Pemeriksaan manual

Setelah menyiapkan project Supabase pengujian dengan migrasi yang sesuai, verifikasi:

- Pendaftaran Member dengan nama anggota aktif, termasuk penolakan ketika nama tersebut sudah terhubung ke akun lain.
- Upload bukti di atas 2 MiB ditolak di aplikasi dan batas bucket Storage sesuai.
- Role Member dapat membuka Dashboard, Anggota, Transaksi, Laporan Bulanan, dan Laporan Kesalahan, lalu mengirim laporan.
- Role Bendahara dapat menandai laporan sebagai sudah ditinjau; status tersebut terlihat oleh Member.
- Member tidak dapat menulis transaksi ke tabel finance, termasuk melalui Supabase client.
- Panduan onboarding tetap tertutup setelah dilewati dan dapat dibuka kembali dari menu Panduan.
- Panel Notifikasi tetap berada dalam viewport pada lebar 320px, 375px, dan 430px.
