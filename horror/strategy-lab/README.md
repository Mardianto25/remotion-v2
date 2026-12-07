# 3n04 Auto Content Strategy & Publish

Workflow otomatis untuk channel YouTube **@3n04**, dengan niche default **renungan Islam dan motivasi**.

## Menjalankan
GitHub Actions → **00 - 3n04 | Auto Content Strategy & Publish** → Run workflow.

Input yang bisa diubah:
- Niche (default: renungan Islam dan motivasi)
- Rentang riset 14/30/60 hari
- Kata kunci YouTube (dipisahkan koma)

## Alur otomatis
1. Mengumpulkan sampel video YouTube dan statistik publik sesuai query/periode.
2. Sistem membaca riwayat tema dari Strategy Lab dan seluruh folder data Long Video (judul, premis, sudut pandang, deskripsi/narasi).
3. Gemini membandingkan konflik, pesan utama, premis, dan sudut pandang ide baru dengan riwayat produksi; tema yang sama atau terlalu mirip wajib diganti.
4. Gemini menganalisis pola dan menyusun lima ide yang lolos pemeriksaan; ide pertama diurutkan sebagai prioritas tertinggi.
5. Ide pertama otomatis dipilih tanpa approval manual; tahap produksi akan berhenti jika laporan tidak menyertakan hasil pemeriksaan riwayat.
6. Pipeline Long Video yang sudah ada dipakai untuk membuat naskah, visual, audio/subtitle, thumbnail/SEO, dan render.
7. Video diunggah ke channel 3N (@3n04) menggunakan OAuth secret channel 3N.
8. Uploader memverifikasi status video dan jadwal publikasi dari YouTube sebelum menandai proses berhasil.

## Anti-duplikasi tema\nSebelum ide dipilih, riset membaca hingga 250 entri riwayat dari `horror/data/strategy-lab/` dan `horror/data/long-video/`, termasuk `selected-for-production.json`, `story.json`, dan `youtube-metadata.json`. Gemini diminta menolak pengulangan substansial pada tema, konflik, pesan, premis, maupun sudut pandang—bukan hanya judul. Jika pemeriksaan riwayat tidak tersedia, produksi diblokir. Riwayat yang ditemukan ikut disimpan pada laporan riset harian.\n\n## GitHub Secrets yang dibutuhkan
- `YOUTUBE_API_KEY`
- `GEMINI_API_KEY`
- `CF_ACCOUNT_ID_V2`
- `CF_API_TOKEN_V2`
- `YOUTUBE_CLIENT_ID_3N`
- `YOUTUBE_CLIENT_SECRET_3N`
- `YOUTUBE_REFRESH_TOKEN_3N`
- `YOUTUBE_ANALYTICS_REFRESH_TOKEN_3N` (OAuth token dengan scope `https://www.googleapis.com/auth/yt-analytics.readonly` dan akses channel 3n04)
- `OPENROUTER_API_KEY` (opsional, fallback SEO)

Workflow memasang ArboTTS di runner GitHub Actions. Visual seluruh scene video dan thumbnail menggunakan Cloudflare FLUX.1-schnell dengan akun V2, dengan style terkunci 3d-cinematic-animation. Foto stok fallback dinonaktifkan agar identitas visual tetap konsisten. Durasi produksi default 6 menit dan gaya visual 3D cinematic animation (stylized 3D animated feature-film).

## Jadwal publikasi
Uploader menggunakan mekanisme jadwal WIB yang sudah ada (slot 06.00 atau 19.00 berikutnya). Video diunggah sebagai private dan status/jadwal diverifikasi sebelum thumbnail dipasang. Jika verifikasi gagal, workflow berhenti dan video tidak dianggap berhasil terjadwal.

## Performance Analyzer
Setelah produksi dan upload berhasil, workflow membaca YouTube Analytics API untuk 28 hari terakhir (hingga kemarin, zona waktu Jakarta). Laporan meliputi views, watch time, average view duration, average view percentage, likes, comments, shares, subscriber gains/losses, serta impressions/CTR jika API mengembalikannya. Viewed-vs-swiped Shorts dan kurva retensi per detik tidak diasumsikan tersedia.

Output:
- `horror/data/long-video/performance/YYYYMMDD/channel-performance.json`
- `horror/data/long-video/performance/YYYYMMDD/channel-performance.md`

## Output dan isolasi
- Riset: `horror/data/strategy-lab/YYYYMMDD/research-report.json`
- Ide terpilih: `horror/data/strategy-lab/YYYYMMDD/selected-for-production.json`
- Aset produksi: `horror/data/long-video/long-3n04-<run>-<attempt>/`
- Video render: `horror/long-out/long-3n04-<run>-<attempt>/long-video.mp4`
- State upload: `horror/data/long-video/<output-id>/youtube-upload-3N.json`

Workflow hanya menulis checkpoint ke namespace Long Video dan Strategy Lab. Workflow Shorts dan workflow produksi manual yang sudah ada tidak diubah atau dipanggil. Namun, workflow ini memang memakai kembali script Long Video yang ada.
