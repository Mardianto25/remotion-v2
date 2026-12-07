import { GoogleGenAI } from "@google/genai";
import { readFileSync } from "node:fs";
import { config } from "../config.js";
import { generateGeminiContent } from "./geminiFallback.js";

const STORYTELLING_SKILL_URL = new URL("../../../.agents/skills/pov-storytelling/SKILL.md", import.meta.url);

function loadStorytellingSkill() {
  const markdown = readFileSync(STORYTELLING_SKILL_URL, "utf8");
  // Frontmatter and the human-facing output checklist are not prompt instructions:
  // the generator must continue returning its strict production JSON schema.
  return markdown
    .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "")
    .replace(/\n## 11\. Required output when creating a story[\s\S]*$/, "")
    .trim();
}

const AUDIO_PRODUCTION_SKILL_URL = new URL("../../../.agents/skills/audio-production/SKILL.md", import.meta.url);

function loadAudioProductionSkill() {
  return readFileSync(AUDIO_PRODUCTION_SKILL_URL, "utf8")
    .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "")
    .trim();
}

function extractJson(raw) {
  const text = String(raw || "").trim();
  if (!text) throw new Error("Respons Gemini kosong. Periksa model, API key, dan quota.");

  const cleaned = text
    .replace(/^\x60{3}(?:json)?\s*/i, "")
    .replace(/\s*\x60{3}$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start < 0 || end <= start) {
      throw new Error("Gemini tidak mengembalikan objek JSON. Awal respons: " + cleaned.slice(0, 500));
    }
    try {
      return JSON.parse(cleaned.slice(start, end + 1));
    } catch (error) {
      throw new Error("JSON Gemini tidak valid: " + error.message + ". Awal respons: " + cleaned.slice(0, 500));
    }
  }
}

function normalizeStory(input, topic, selectedGenre = "mystery") {
  let value = input;
  for (let i = 0; i < 3; i++) {
    if (value && !Array.isArray(value.scenes)) {
      const nested = value.story || value.data || value.result || value.output;
      if (nested && typeof nested === "object") value = nested;
    }
  }

  const rawScenes = value.scenes || value.sceneList || value.shots;
  if (!Array.isArray(rawScenes) || rawScenes.length === 0) {
    throw new Error("JSON Gemini tidak memiliki array scenes. Properti yang diterima: " + Object.keys(value || {}).join(", "));
  }

  const scenes = rawScenes.map((scene, index) => ({
    id: scene.id ?? index + 1,
    heading: scene.heading || scene.title || scene.name || `Adegan ${index + 1}`,
    narration: scene.narration || scene.voiceover || scene.script || scene.text || "",
    visualPrompt: scene.visualPrompt || scene.imagePrompt || scene.visual_prompt || scene.prompt || "",
    searchQuery: scene.searchQuery || scene.search_query || scene.query || "",
    mood: scene.mood || "misterius",
    audioCues: Array.isArray(scene.audioCues) ? scene.audioCues : []
  }));

  const narration = value.narration || value.fullNarration || value.full_narration ||
    value.script || value.voiceover || scenes.map(scene => scene.narration).filter(Boolean).join("\n\n");

  if (!narration.trim()) {
    throw new Error("Narasi utama dan narasi per-scene kosong. Properti JSON: " + Object.keys(value || {}).join(", "));
  }

  const missingVisual = scenes.filter(scene => !scene.visualPrompt && !scene.searchQuery);
  if (missingVisual.length) {
    throw new Error(`Ada ${missingVisual.length} scene tanpa visualPrompt/searchQuery. Contoh scene: ${JSON.stringify(missingVisual[0]).slice(0, 400)}`);
  }

  return {
    title: value.title || value.videoTitle || topic,
    description: value.description || value.summary || "",
    category: value.category || (selectedGenre === "mystery" ? "Horror & Mystery" : selectedGenre),
    genre: value.genre || selectedGenre,
    disclaimer: value.disclaimer || "Kisah ini memuat legenda dan dramatisasi. Bagian yang belum terverifikasi tidak disajikan sebagai fakta.",
    narration,
    finalReveal: value.finalReveal || value.revelation || "",
    endingType: value.endingType || "twist_with_open_loop",
    endingHook: value.endingHook || value.cliffhanger || "",
    endingQuestion: value.endingQuestion || value.nextEpisodeQuestion || "",
    scenes
  };
}

export async function generateStory(topic, options = {}) {
  const durationMinutes = Math.max(5, Math.min(6, Number(options.durationMinutes || 6)));
  const longVideo = options.longVideo === true;
  const selectedGenre = String(options.genre || process.env.STORY_GENRE || "mystery");
  const targetWords = longVideo ? Math.round(durationMinutes * 130) : 250;
  // Duration is a ceiling/guide, not a word-count quota. Never pad a useful 5–6 minute script to fill 10 minutes.
  const minWords = longVideo ? Math.round(durationMinutes * 105) : 240;
  const maxWords = longVideo ? Math.round(durationMinutes * 130) : 270;
  const sceneCount = longVideo ? Math.max(6, Math.min(60, Math.round(durationMinutes * 2.2))) : 7;
  const selectedStyle = String(process.env.HORROR_VISUAL_STYLE || "cinematic-3d").toLowerCase();
  const visualStylePrompt = longVideo && (selectedStyle === "2d" || selectedStyle === "2d-animation") ? "premium cinematic 2D animation, semi-realistic illustrated characters, detailed linework, hand-painted environment, textured painterly shading" : selectedStyle === "3d-cinematic-animation" ? "premium cinematic 3D animated feature-film style, fully modeled expressive 3D characters and environments, natural human proportions, subtle character acting and gestures, physically based materials, detailed textures, smooth cinematic lighting, depth of field, polished Unreal Engine animation quality" : "high-end cinematic 3D CGI, realistic 3D characters and environments, physically based materials, detailed textures, volumetric lighting, cinematic depth, Unreal Engine quality render";
  if (!config.geminiApiKey) throw new Error("GEMINI_API_KEY belum diatur.");
  const ai = new GoogleGenAI({ apiKey: config.geminiApiKey });
  const storytellingSkill = loadStorytellingSkill();
  const audioProductionSkill = loadAudioProductionSkill();
  const prompt = [
    "AUDIO PRODUCTION SKILL WAJIB DIIKUTI saat merancang audioCues per scene:\\n" + audioProductionSkill,
    "EDITORIAL SKILL WAJIB DITERAPKAN (gunakan sebagai pedoman kualitas cerita; jangan mengubah schema JSON produksi):\\n" + storytellingSkill,
    "Jika pedoman skill bertentangan dengan kebutuhan format produksi, pertahankan schema JSON dan aturan teknis pada prompt ini. Untuk topik informatif/perbandingan, pertahankan akurasi, asumsi transparan, dan POV imersif tanpa memaksakan twist fiksi.",
    longVideo ? "Buat naskah video YouTube panjang genre " + selectedGenre + " untuk " + String(process.env.YOUTUBE_CHANNEL_NAME || "Ruang Cerita Indonesia") + ". Durasi " + durationMinutes + " menit adalah batas produksi (panduan " + minWords + "-" + maxWords + " kata), bukan alasan untuk menambah filler. Sesuaikan hasil dengan jenis topik: untuk mystery/horror bangun pertanyaan, petunjuk, eskalasi, dan payoff yang masuk akal; untuk drama/inspirational/islamic bangun konflik manusia, pilihan, konsekuensi, dan penutup yang terasa alami tanpa memaksakan ceramah; untuk history/education jelaskan fakta secara akurat dan menarik; untuk perbandingan/keputusan berikan kriteria, asumsi, risiko, dan kesimpulan yang bisa diterapkan. Jangan memaksakan twist, pesan moral, atau format perbandingan jika tidak sesuai topik." : "Buat naskah cerita Indonesia untuk YouTube Shorts Ruang Cerita Indonesia dengan target durasi 115-125 detik, 6-8 scene, dan 240-270 kata. Jangan kurang dari 240 kata dan jangan melebihi 270 kata.",
    "Prioritaskan cerita yang padat, mengalir, sinematik, dan membuat penonton ingin terus menonton. Jangan memperpanjang cerita dengan pengulangan, basa-basi, atau deskripsi suasana yang tidak menambah ketegangan.",
    longVideo ? "GAYA BAHASA WAJIB: gunakan bahasa Indonesia sehari-hari yang sederhana, sopan, hangat, dan mudah dipahami berbagai kalangan. Jangan terlalu formal, kaku, atau memakai istilah yang terdengar tinggi/rumit. Pilih kata yang biasa dipakai saat ngobrol dengan sopan, bukan bahasa gaul berlebihan. Buat kalimat pendek dan jelas, seperti sedang menjelaskan kepada teman atau keluarga. Jika terpaksa memakai istilah teknis atau keuangan, langsung jelaskan artinya dengan contoh sederhana. Hindari jargon, kalimat berbelit, istilah asing yang tidak perlu, dan gaya menggurui. Tetap jaga kesopanan, ketepatan informasi, dan kedalaman pembahasan." : "Gunakan bahasa Indonesia yang sederhana, alami, sopan, dan mudah dipahami. Hindari kalimat kaku, istilah rumit, serta bahasa gaul yang berlebihan.",

    "PENGALAMAN PENONTON WAJIB TERASA PERSONAL: tulis cerita dengan sudut pandang imersif yang membuat penonton merasa berada di dalam kejadian, bukan hanya menyaksikan tokoh lain. Jika judul memakai POV, jadikan penonton sebagai pusat pengalaman (POV orang kedua: kamu), bukan karakter bernama yang diceritakan dari jauh. Gunakan detail konkret yang bisa dibayangkan: apa yang kamu lihat, dengar, pegang, rasakan, takutkan, kehilangan, dan keputusan yang harus kamu ambil. Bangun adegan melalui tindakan dan konsekuensi, bukan deskripsi panjang. Sisipkan pilihan atau dilema yang membuat penonton ikut berpikir: 'Apa yang akan kamu lakukan jika berada di posisi ini?' Gunakan sapaan 'kamu' secara natural dan bervariasi, jangan diulang di setiap kalimat hingga terasa dibuat-buat. Hindari kalimat generik seperti 'kamu merasa sedih'; tunjukkan emosi melalui reaksi, detail situasi, dan pikiran tokoh/penonton. Pertahankan konsistensi sudut pandang dari awal sampai akhir; jangan tiba-tiba berpindah menjadi narator orang ketiga. Untuk kisah informatif atau perbandingan, imersi tidak boleh mengorbankan akurasi fakta dan transparansi asumsi.",
    longVideo ? "OPENING HOOK WAJIB DAN HARUS TERDENGAR SEJAK DETIK PERTAMA: 0–10 detik pertama (sekitar 20–28 kata) harus langsung berupa kalimat yang menghentikan scroll: konflik/dilema yang sangat spesifik, konsekuensi mengejutkan, pertanyaan tajam, atau situasi yang membuat penonton merasa terlibat. Gunakan pola seperti: \"Bayangkan kalau besok..., apa yang akan kamu lakukan?\" atau \"Kamu mungkin mengira..., padahal...\" Sesuaikan dengan topik, jangan menyalin contoh mentah. Kalimat pertama harus menjadi hook, bukan sapaan, bukan judul yang dibacakan, bukan perkenalan tokoh, bukan salam, bukan intro channel, bukan ajakan subscribe. Setelah hook, beri janji singkat tentang hal penting yang akan penonton pahami, lalu langsung masuk ke konflik/konteks. Jangan habiskan 15 detik pertama untuk membangun suasana. Pastikan hook benar-benar menjadi awal narration dan scene pertama; jangan letakkan hook di tengah scene atau hanya di description. Akhiri cerita dengan payoff yang menjawab rasa penasaran yang dibangun hook." : "Gunakan struktur alur yang jelas: (1) hook mengerikan atau pertanyaan misterius dalam 1-2 kalimat pertama, langsung memancing rasa penasaran; (2) pengenalan tokoh dan lokasi secara singkat; (3) kejadian ganjil yang mulai mengganggu; (4) ancaman meningkat dengan petunjuk baru atau konsekuensi yang makin nyata; (5) klimaks yang menjadi puncak teror; (6) ending atau twist yang kuat dan membekas.",
    'RETENTION ENDING WAJIB: dua scene terakhir harus memberi payoff atas konflik utama, lalu menghadirkan satu fakta, bukti, konsekuensi, atau detail baru yang mengubah pemahaman penonton. Untuk cerita standalone, selesaikan konflik utama terlebih dahulu lalu sisakan satu misteri/implikasi kecil yang membuat penonton terus memikirkannya. Untuk cerita serial, akhiri dengan cliffhanger konkret yang membuka konflik episode berikutnya. Setelah payoff/ending cerita, tambahkan satu kalimat CTA singkat dan natural sebagai penutup video, bukan menggantikan ending cerita. Untuk topik perbandingan, ajak penonton memilih salah satu opsi dan menuliskan alasannya di komentar, misalnya "Kalau kalian, pilih yang mana? Tulis di komentar." Untuk topik lain, ajak penonton menulis pendapat atau teori mereka di komentar. CTA harus berada di scene penutup tersendiri dan masuk ke narration lengkap. Jangan mengakhiri cerita dengan tokoh hanya termenung, berjalan pergi, layar gelap, atau refleksi umum.',
    longVideo ? "GAYA NARASI WAJIB: gunakan POV orang kedua yang imersif, seolah penonton sendiri sedang mengalami dilema dan berpikir keras mengambil keputusan. Sapa penonton secara natural dengan 'kamu' atau 'kita'; gunakan situasi sehari-hari yang membuat penonton merasa, 'ini gue banget'. Untuk topik perbandingan seperti KPR vs ngontrak, jangan membuat tokoh fiktif bernama Maya atau menceritakan orang lain dari sudut pandang orang ketiga. Bangun skenario langsung: 'Bayangkan kamu punya penghasilan sekian. Kamu ingin punya rumah, tapi cicilan membuatmu ragu...' Ajak penonton menimbang pilihan bersama narator, ungkap konsekuensi tiap opsi, lalu beri kesimpulan berdasarkan kondisi yang berbeda. Hindari gaya artikel, laporan, ceramah, atau presenter yang hanya membacakan data. Tetap akurat: angka harus disertai asumsi yang jelas, jangan mengarang pengalaman pribadi seolah fakta nyata. NASKAH HARUS RINGKAS: setiap kalimat membawa informasi, emosi, atau keputusan baru; hapus basa-basi, pengulangan, penjelasan yang sudah jelas, dan transisi panjang. Pilih hanya 3–4 poin paling penting yang benar-benar menjawab pertanyaan penonton; jangan membuat daftar terlalu panjang. RETENTION & PACING: buka dengan hook 5–15 detik, lalu langsung ke inti. Setiap 20–30 detik berikan informasi, angka, contoh, konsekuensi, atau perubahan perspektif baru. Jangan mengulang kesimpulan. Jika topik berupa perbandingan (mis. KPR vs ngontrak), bandingkan kriteria yang sama satu per satu (biaya awal, pengeluaran bulanan, risiko, fleksibilitas, hasil jangka panjang), tampilkan angka dan asumsi secara jelas, lalu simpulkan pilihan yang lebih cocok untuk kondisi tertentu. Durasi mengikuti kelengkapan materi, bukan dipaksakan mencapai batas yang diminta." : "Pastikan ada perkembangan cerita atau informasi baru setiap 10-20 detik. Dalam 3-5 detik pertama, buka dengan kejadian paling ganjil/menyeramkan atau pertanyaan yang spesifik. Hindari intro channel, salam, ajakan subscribe di awal, dan latar belakang panjang. Jangan mengulang informasi yang sudah diketahui penonton, jangan terlalu cepat mengungkap sosok/rahasia utama, dan jangan menutup cerita secara terburu-buru.",
    "Buat " + (longVideo ? sceneCount + "-" + Math.min(60, sceneCount + 4) : "6-8") + " scene" + " yang mengikuti urutan narasi. Setiap scene harus mewakili satu momen visual yang jelas dan berbeda, bukan memecah satu kalimat menjadi banyak scene. Untuk perbandingan, scene harus bergantian/berpasangan menunjukkan kedua opsi dan visual angka/konsekuensinya.",
    "Jika mengangkat lokasi, legenda, atau peristiwa nyata, bedakan fakta, legenda, kesaksian, dan dramatisasi. Jangan mengarang sumber, tanggal, kutipan, atau menyebut cerita sebagai kisah nyata tanpa dasar. Hindari gore eksplisit.",
    "Narasi lengkap harus konsisten dengan gabungan narration pada seluruh scene. Setiap scene.narration WAJIB berupa potongan VERBATIM yang berurutan dari narration lengkap: salin kalimat persis, jangan parafrase, jangan menambah/mengurangi kata, dan jangan mengubah urutan. Scene pertama dimulai dari awal cerita dan scene terakhir berakhir di akhir cerita.",
    "Kembalikan satu objek JSON valid tanpa markdown atau code fence. Gunakan tepat struktur berikut:",
    "JSON schema: {title, description, category, disclaimer, finalReveal, endingType, endingHook, endingQuestion, narration (sekitar " + minWords + "-" + maxWords + " kata), scenes: [{id, heading, narration, audioCues, visualPrompt (English, " + (longVideo ? "landscape 16:9" : "vertical portrait 9:16") + "), searchQuery, mood}]}",
    "SETIAP SCENE WAJIB MEMILIKI audioCues: array cue audio non-narasi yang benar-benar terdengar dari kejadian atau lingkungan pada adegan tersebut. Jangan hanya memberi ambience musik; catat setiap aksi yang menghasilkan suara dan tempatkan tepat pada momen visualnya. Contoh: tombol bel ditekan = doorbell, pintu diketuk = door-knock, pintu dibuka/ditutup = door-open/door-close, kendaraan melintas = car-pass/vehicle, langkah di kayu/kerikil = footsteps-wood/footsteps-gravel, notifikasi pesan = notification, panggilan masuk = phone-ringtone, hujan/petir = rain/thunder, benda pecah = glass-break. Jangan mengganti efek aksi spesifik dengan whoosh atau impact generik. Identifikasi semua aksi/benda/lingkungan yang secara wajar harus punya suara: HP berdering atau bergetar, notifikasi, alarm, ketukan/pintu dibuka/ditutup, langkah kaki/berlari, kendaraan/mesin/klakson, hujan/petir/angin, air/keran, benda jatuh/pecah, ketikan keyboard, napas/terengah, jam berdetak, keramaian, ambience ruangan, bel pintu, kunci, sakelar lampu, mobil melintas, motor, gonggongan anjing, kucing mengeong, ayam berkokok, tangisan, tawa, api menyala, tetesan air, kertas diremas, gesekan pakaian, langkah di kerikil/kayu, siulan angin, dan suara gagak sesuai cerita. Jangan menambahkan suara yang tidak terjadi. Format: audioCues: [{sound (salah satu: phone-ringtone, phone-vibration, notification, alarm, footsteps, running, door-knock, door-open, door-close, rain, thunder, wind, water, vehicle, horn, typing, impact, glass-break, heartbeat, breathing, clock, crowd, room-tone, birds, whoosh, doorbell, keys, light-switch, car-pass, motorcycle, dog-bark, cat-meow, rooster, crying, laughter, fire, water-drip, paper-rustle, cloth-rustle, footsteps-gravel, footsteps-wood, wind-whistle, crow-caw), action (deskripsi singkat kejadian), timing (start|middle|end), intensity (low|medium|high)}]. Jika scene tidak membutuhkan efek khusus, gunakan ambience yang relevan atau array kosong. Audio cue harus mengikuti aksi spesifik, bukan sekadar kata kunci narasi.",
    "Setiap scene wajib memiliki narration dan minimal salah satu dari visualPrompt atau searchQuery.",
    "visualPrompt wajib bahasa Inggris dan memakai gaya visual berikut: " + visualStylePrompt + (longVideo ? ", landscape 16:9" : ", vertical portrait 9:16") + ", no text, no logo, no watermark. Jangan menulis prompt sebagai foto dokumenter atau gambar stok.",
    longVideo ? "Buat tokoh utama dan karakter penting konsisten antar-scene: pertahankan umur, bentuk wajah, rambut, pakaian, ciri fisik, dan detail penampilan yang sama saat mereka muncul kembali. Deskripsikan ciri penting tersebut di setiap visualPrompt." : "Buat karakter utama dan entitas supernatural konsisten antar-scene: pertahankan umur, bentuk wajah, rambut, pakaian, ciri fisik, dan detail penampilan yang sama saat karakter muncul kembali. Deskripsikan kembali ciri penting tersebut di setiap visualPrompt karena setiap gambar dibuat secara terpisah.",
    "Variasikan framing antar-scene (wide establishing shot, medium shot, close-up, over-the-shoulder, low angle) sesuai momen cerita. Hindari mengulang komposisi yang sama.",
    longVideo ? "Jaga kualitas visual sinematik yang serius dan sesuai genre. Ikuti style yang dipilih pengguna; hindari gaya generik dan gore eksplisit." : "Gaya visual harus serius, menyeramkan, realistis seperti film horor CGI 3D; bukan kartun, anime, ilustrasi, atau game low-poly. Hindari gore dan kekerasan eksplisit.",
    "Topik: " + topic
  ].join("\n");

  const response = await generateGeminiContent(ai, {
    contents: prompt,
    config: { responseMimeType: "application/json", ...(longVideo ? { maxOutputTokens: 24000 } : {}) }
  });

  const parsed = extractJson(response.text);
  const normalized = normalizeStory(parsed, topic, selectedGenre);
  if (!longVideo) {
    const words = normalized.narration.trim().split(/\s+/).filter(Boolean).length;
    if (words < 240 || words > 270) throw new Error("Naskah Shorts memiliki " + words + " kata; standar wajib 240-270 kata.");
    if (normalized.scenes.length < 6 || normalized.scenes.length > 8) throw new Error("Naskah Shorts wajib memiliki 6-8 scene; ditemukan " + normalized.scenes.length + ".");
  }
  return normalized;
}
