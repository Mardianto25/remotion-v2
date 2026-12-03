# Long Video Pipeline

Long Video memiliki dua mode produksi yang terpisah dari pipeline Shorts. Keduanya memakai engine visual, audio, subtitle, thumbnail, SEO, renderer, dan uploader yang sama, tetapi memiliki sumber cerita yang berbeda.

## Mode produksi

### 1. Standalone — satu video utuh

Gunakan workflow **09 - LONG 02 | Story**:
- `video_mode=standalone`
- Isi `output_id` dengan ID unik berawalan `long-`, misalnya `long-kisah-keluarga`.
- Isi topik, genre, visual style, dan target durasi 5, 8, 10, 12, atau 15 menit. Default yang disarankan adalah 10 menit.
- Kosongkan `series_id`; jangan isi nomor episode.
- AI menulis satu cerita lengkap dengan pembukaan, konflik, klimaks, dan ending tuntas.
- Hasil akhirnya satu MP4 landscape 1920×1080, bukan beberapa file episode.

### 2. Series / Episode — cerita bersambung

1. Jalankan workflow **08 - LONG 01 | Season Plan**. Season ID otomatis diawali `long-`.
2. Season Plan saat ini mendukung 4, 6, 8, 10, atau 12 episode dengan target durasi 1–8 menit per episode.
3. Jalankan workflow **09 - LONG 02 | Story** dengan `video_mode=series_episode`, `series_id`, dan `episode_number`.
4. Isi `output_id` dengan pola `<series-id>-episode-XX`, misalnya `long-kisah-keluarga-episode-01`. Kosongkan `topic`.
5. Setiap episode memiliki naskah dan MP4 sendiri. Episode non-finale dapat memakai cliffhanger; episode finale menyelesaikan konflik utama.

## Tahap produksi bersama

Jalankan tahap berikut dengan `output_id` yang sama. Untuk tahap 03–07, masukkan kembali durasi yang sama seperti tahap Story.

1. **08 — Season Plan** (opsional, hanya untuk Series / Episode).
2. **09 — Story** (pilih Standalone atau Series / Episode).
3. **10 — Images** — generate gambar landscape 16:9 dan mendukung resume.
4. **11 — Audio & Subtitles** — generate narasi MP3 dan subtitle VTT. Narasi panjang otomatis dipecah menjadi beberapa bagian TTS lalu digabungkan.
5. **12 — Thumbnail & SEO** — thumbnail 1280×720 dan metadata video panjang.
6. **13 — Render 16:9** — satu file MP4 1920×1080.
7. **14 — Upload YouTube** — upload sebagai PRIVATE dan pasang thumbnail landscape.

Setiap tahap menyimpan checkpoint ke Git dan artifact GitHub Actions. Shorts tetap menggunakan workflow dan foldernya sendiri.

## Upload YouTube

Upload default menggunakan status **PRIVATE**. Gunakan `new_video` untuk upload baru. Jika video berhasil diupload tetapi thumbnail gagal, jalankan ulang workflow 14 dengan `retry_thumbnail`; mode ini hanya mengulang pemasangan thumbnail, bukan mengupload video duplikat.

## Batasan

- Standalone: target durasi 5, 8, 10, 12, atau 15 menit (default 10 menit); audio/render memiliki toleransi hingga 15 menit 30 detik.
- Series / Episode: target durasi 1–8 menit per episode.
- Output video landscape 1920×1080 (16:9); thumbnail 1280×720.
- Long Video tidak memakai hashtag `#Shorts`.
- Data, aset, checkpoint, dan output Long Video terpisah dari Shorts.
