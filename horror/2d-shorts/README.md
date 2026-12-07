# 2D Cartoon Shorts — Manual Asset Pipeline

Pipeline terpisah dari workflow video panjang dan Shorts lama. Tidak memakai Gemini/FLUX dan tidak melakukan upload YouTube otomatis.

## Struktur aset manual
Letakkan file PNG transparan/JPG di:
- `public/2d-shorts/characters/` — sprite karakter (PNG transparan)
- `public/2d-shorts/backgrounds/` — background portrait 1080x1920
- `public/2d-shorts/props/` — properti PNG transparan
- `public/2d-shorts/audio/` — voiceover.mp3 dan music.mp3 (opsional)

Nama file karakter dan background harus sesuai dengan `data/2d-shorts/short.json`. Aset master awal adalah lembar referensi; potong/simpan tiap karakter, pose, ekspresi, dan background sebagai file terpisah sebelum produksi. File contoh placeholder disediakan di tiap folder.

## Membuat video
1. Upload aset manual ke folder di atas.
2. Edit `data/2d-shorts/short.json`.
3. Buka Actions → **2D Cartoon Shorts — Manual Render** → Run workflow.
4. Unduh artifact MP4.

Output 1080x1920, 30 fps. Workflow hanya render dan menyimpan artifact; tidak mengubah workflow lain atau mengunggah video.
