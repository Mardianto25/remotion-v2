# 3n04 Content Strategy Lab (Isolated)

Modul riset strategi konten khusus channel YouTube **3n04** dengan niche default **renungan Islam dan motivasi**. Niche dan kata kunci tetap bisa diganti saat menjalankan workflow.

Modul ini **tidak mengubah atau memanggil** generator story, SEO, thumbnail, render, upload, scheduler, maupun workflow produksi yang sudah ada.

## Menjalankan
GitHub Actions → **00 - 3n04 | Content Strategy Lab (Isolated)** → Run workflow.

Secrets yang dibutuhkan:
- `YOUTUBE_API_KEY`
- `GEMINI_API_KEY`

Input:
- niche (default: renungan Islam dan motivasi)
- rentang 14/30/60 hari
- kata kunci pencarian dipisahkan koma

Kata kunci default:
- renungan Islam
- motivasi Islami
- kisah inspiratif Islam
- ceramah singkat Islam
- quotes Islami

## Output
Laporan disimpan di `horror/data/strategy-lab/YYYYMMDD/research-report.json`.

Isinya:
- Sampel video YouTube dan statistik publik
- Pola tema, judul, thumbnail, dan pemicu emosi
- Analisis video teratas
- Tepat lima ide konten orisinal
- Lima alternatif judul dan konsep thumbnail per ide
- Kalender konten 30 hari (8-12 konten)
- Catatan keterbatasan data dan langkah berikutnya

## Batasan dan pengamanan
- Hanya video yang ditemukan dari query YouTube Data API; bukan seluruh video di niche.
- CTR dan audience retention tidak tersedia lewat endpoint ini.
- Status laporan selalu `pending_approval`; tidak ada auto-approval.
- Workflow hanya menulis ke `horror/data/strategy-lab/`.
- Tidak ada integrasi ke production pipeline sampai ada persetujuan dan perubahan terpisah.
