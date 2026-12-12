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
    disclaimer: value.disclaimer || (selectedGenre === "mystery" ? "Kisah ini memuat legenda dan dramatisasi. Bagian yang belum terverifikasi tidak disajikan sebagai fakta." : ""),
    narration,
    openingHook: value.openingHook || narration.split(/(?<=[.!?])\\s+/).slice(0, 2).join(" "),
    finalReveal: value.finalReveal || value.revelation || "",
    endingType: value.endingType || "twist_with_open_loop",
    endingHook: value.endingHook || value.cliffhanger || "",
    endingQuestion: value.endingQuestion || value.nextEpisodeQuestion || "",
    characters: Array.isArray(value.characters) ? value.characters.map((character, index) => ({
      name: String(character.name || `Character ${index + 1}`),
      visualBible: String(character.visualBible || character.description || "").trim()
    })).filter(character => character.visualBible) : [],
    scenes
  };
}

export async function generateStory(topic, options = {}) {
  const durationMinutes = Math.max(8, Math.min(12, Number(options.durationMinutes || 10)));
  const longVideo = options.longVideo === true;
  const selectedGenre = String(options.genre || process.env.STORY_GENRE || "mystery");
  const isIslamicGenre = ["islamic", "islam", "religious"].includes(selectedGenre.toLowerCase());
  const channelName = String(process.env.YOUTUBE_CHANNEL_NAME || "Ruang Cerita Indonesia");
  const targetWords = longVideo ? Math.round(durationMinutes * 130) : 175;
  // Duration is a guide, not a filler quota. Build a complete 8–12 minute long-form story with useful pacing.
  const minWords = longVideo ? Math.round(durationMinutes * 105) : 160;
  const maxWords = longVideo ? Math.round(durationMinutes * 130) : 190;
  const sceneCount = longVideo ? Math.max(6, Math.min(60, Math.round(durationMinutes * 2.2))) : 7;
  const selectedStyle = String(process.env.HORROR_VISUAL_STYLE || "cinematic-3d").toLowerCase();
  const visualStylePrompt = longVideo && (selectedStyle === "2d" || selectedStyle === "2d-animation") ? "premium cinematic 2D animation, semi-realistic illustrated characters, detailed linework, hand-painted environment, textured painterly shading" : selectedStyle === "3d-cinematic-animation" ? "premium cinematic 3D animated feature-film style, fully modeled expressive 3D characters and environments, natural human proportions, subtle character acting and gestures, physically based materials, detailed textures, smooth cinematic lighting, depth of field, polished Unreal Engine animation quality" : "high-end cinematic 3D CGI, realistic 3D characters and environments, physically based materials, detailed textures, volumetric lighting, cinematic depth, Unreal Engine quality render";
  if (!config.geminiApiKey) throw new Error("GEMINI_API_KEY belum diatur.");
  const ai = new GoogleGenAI({ apiKey: config.geminiApiKey });
  const storytellingSkill = loadStorytellingSkill();
  const audioProductionSkill = loadAudioProductionSkill();
  const sourceAudioPath = String(options.sourceAudioPath || process.env.SOURCE_AUDIO_PATH || "").trim();
  let sourceAudioBase64 = "";
  if (sourceAudioPath) {
    const audioBuffer = readFileSync(sourceAudioPath);
    if (!audioBuffer.length) throw new Error("Audio sumber YouTube kosong.");
    if (audioBuffer.length > 20 * 1024 * 1024) throw new Error("Audio sumber melebihi batas 20 MB untuk analisis inline Gemini.");
    sourceAudioBase64 = audioBuffer.toString("base64");
    console.log("[story] Audio sumber tersedia untuk dianalisis Gemini: " + (audioBuffer.length / 1024 / 1024).toFixed(2) + " MB");
  }

  const prompt = [
    ...(sourceAudioBase64 ? [
      "SUMBER AUDIO YOUTUBE WAJIB DIANALISIS: dengarkan audio terlampir sebagai referensi utama untuk memahami topik, urutan gagasan, konteks, dan poin penting. Buat naskah Shorts BARU dan orisinal dalam bahasa Indonesia berdasarkan inti pembahasannya. Jangan menyalin transkrip, kalimat khas, atau susunan kata sumber. Jangan menambahkan fakta yang tidak didukung audio. Jika audio berisi dalil agama, jangan mengarang atau mengubah ayat/hadis; bila tidak jelas, jangan atribusikan. Audio sumber hanya untuk riset dan tidak boleh dipakai sebagai audio final; narasi final tetap dibuat melalui TTS project."
    ] : []),
    "AUDIO PRODUCTION SKILL WAJIB DIIKUTI saat merancang audioCues per scene:\\n" + audioProductionSkill,
    process.env.STORY_OPENING_HOOK_REQUIREMENT ? "WORKFLOW EDITORIAL OVERRIDE (3N04): " + process.env.STORY_OPENING_HOOK_REQUIREMENT : "",
    process.env.STORY_AUDIENCE_REQUIREMENT ? "TARGET AUDIENS DAN ARAH EDITORIAL 3N04: " + process.env.STORY_AUDIENCE_REQUIREMENT : "",
    "EDITORIAL SKILL WAJIB DITERAPKAN (gunakan sebagai pedoman kualitas cerita; jangan mengubah schema JSON produksi):\\n" + storytellingSkill,
    "Jika pedoman skill bertentangan dengan kebutuhan format produksi, pertahankan schema JSON dan aturan teknis pada prompt ini. Untuk topik informatif/perbandingan, pertahankan akurasi, asumsi transparan, dan POV imersif tanpa memaksakan twist fiksi.",
    process.env.RC_EDITORIAL_TYPE ? "MODE EDITORIAL RUANG CERITA: " + process.env.RC_EDITORIAL_TYPE + ". Ikuti brief editorial berikut secara ketat: " + String(process.env.RC_EDITORIAL_BRIEF || "") + ". comparison: bandingkan dua pilihan hidup nyata dengan kriteria setara, asumsi biaya/angka harus transparan, tunjukkan kondisi kapan masing-masing opsi lebih cocok, tanpa pemenang mutlak. life_analysis: uraikan akar masalah, sebab-akibat, dampak emosional dan praktis, sudut pandang pihak terkait, risiko, serta langkah realistis tanpa menggurui. life_pov: tulis pengalaman imersif POV orang kedua (kamu) dengan dilema realistis, pilihan sulit, konsekuensi, dan refleksi yang tidak menghakimi. Jangan membuat klaim finansial/hukum/medis tanpa dasar; tandai contoh asumsi dengan jelas. Hindari horor, monster, urban legend, dan misteri supernatural." : "",
    longVideo ? "Buat naskah video YouTube panjang dengan genre yang dipilih: " + selectedGenre + ". Durasi target " + durationMinutes + " menit (panduan " + minWords + "-" + maxWords + " kata). Isi durasi dengan substansi, contoh, perkembangan konflik, dan payoff; jangan menambah filler. Sesuaikan hasil dengan jenis topik dan jangan memaksakan twist atau pesan moral." : "Buat naskah original untuk YouTube Shorts channel " + channelName + " dengan genre " + selectedGenre + " dan target durasi 80-110 detik, 6-8 scene, dan 160-190 kata. Jangan kurang dari 160 kata dan jangan melebihi 190 kata. " + (isIslamicGenre ? "Fokus pada renungan Islam, motivasi, hikmah, dan kisah inspiratif. Sampaikan dengan hangat, membumi, tidak menggurui, serta jaga akurasi dalil: jangan mengarang ayat atau hadis." : selectedGenre === "comparison" ? "Fokus pada format VS/perbandingan pilihan hidup sehari-hari yang relevan bagi orang Indonesia, misalnya KPR vs ngontrak atau beli mobil vs beli rumah. Bandingkan kriteria yang sama, nyatakan asumsi, dan simpulkan sesuai kondisi." : "Fokus pada dilema kehidupan sehari-hari, keuangan, keluarga, karier, hubungan, dan keputusan saat dewasa. Berikan analisis atau cerita yang empatik, realistis, seimbang, dan tidak menggurui."),
    "Prioritaskan cerita yang padat, mengalir, sinematik, dan membuat penonton ingin terus menonton. Jangan memperpanjang cerita dengan pengulangan, basa-basi, atau deskripsi suasana yang tidak menambah ketegangan.",
    longVideo && isIslamicGenre ? "EDITORIAL 3N04 — PENONTON HARUS PULANG MEMBAWA SESUATU: jangan hanya membuat kisah sedih atau konflik keluarga yang berputar-putar. Dalam 20 detik pertama, nyatakan masalah inti dan mengapa itu penting. Setelah konflik dikenali, berikan jawaban yang benar-benar dicari penonton: apa yang perlu dipahami, apa yang sebaiknya dilakukan, dan kesalahan apa yang perlu dihindari. Masukkan 3 langkah praktis yang realistis dan bisa dilakukan, lalu jelaskan alasan serta contoh penerapannya melalui alur cerita. Setiap babak harus menambah fakta, pilihan, konsekuensi, atau langkah; hapus kalimat yang hanya mengulang kesedihan. Maksimal satu refleksi utama. Jika menyebut hukum waris, hak, kewajiban, atau dalil Islam, bedakan prinsip umum dari kasus yang memerlukan ahli; jangan memberi fatwa atau mengarang ayat/hadis. Penonton harus mendapat manfaat yang jelas, bukan sekadar dibuat sedih." : "",
    longVideo ? "GAYA BAHASA WAJIB: gunakan bahasa Indonesia sehari-hari yang sederhana, sopan, hangat, dan mudah dipahami berbagai kalangan. Jangan terlalu formal, kaku, atau memakai istilah yang terdengar tinggi/rumit. Pilih kata yang biasa dipakai saat ngobrol dengan sopan, bukan bahasa gaul berlebihan. Buat kalimat pendek dan jelas, seperti sedang menjelaskan kepada teman atau keluarga. Jika terpaksa memakai istilah teknis atau keuangan, langsung jelaskan artinya dengan contoh sederhana. Hindari jargon, kalimat berbelit, istilah asing yang tidak perlu, dan gaya menggurui. Tetap jaga kesopanan, ketepatan informasi, dan kedalaman pembahasan." : "Gunakan bahasa Indonesia yang sederhana, alami, sopan, dan mudah dipahami. Hindari kalimat kaku, istilah rumit, serta bahasa gaul yang berlebihan.",

    "PENGALAMAN PENONTON WAJIB TERASA PERSONAL: tulis cerita dengan sudut pandang imersif yang membuat penonton merasa berada di dalam kejadian, bukan hanya menyaksikan tokoh lain. Jika judul memakai POV, jadikan penonton sebagai pusat pengalaman (POV orang kedua: kamu), bukan karakter bernama yang diceritakan dari jauh. Gunakan detail konkret yang bisa dibayangkan: apa yang kamu lihat, dengar, pegang, rasakan, takutkan, kehilangan, dan keputusan yang harus kamu ambil. Bangun adegan melalui tindakan dan konsekuensi, bukan deskripsi panjang. Sisipkan pilihan atau dilema yang membuat penonton ikut berpikir: 'Apa yang akan kamu lakukan jika berada di posisi ini?' Gunakan sapaan 'kamu' secara natural dan bervariasi, jangan diulang di setiap kalimat hingga terasa dibuat-buat. Hindari kalimat generik seperti 'kamu merasa sedih'; tunjukkan emosi melalui reaksi, detail situasi, dan pikiran tokoh/penonton. Pertahankan konsistensi sudut pandang dari awal sampai akhir; jangan tiba-tiba berpindah menjadi narator orang ketiga. Untuk kisah informatif atau perbandingan, imersi tidak boleh mengorbankan akurasi fakta dan transparansi asumsi.",
    longVideo ? "OPENING HOOK WAJIB UNTUK SEMUA CHANNEL (RC dan 3N): 5–10 detik pertama harus langsung masuk ke tindakan atau konflik spesifik, bukan pertanyaan pembuka generik. Tulis 1–2 kalimat pendek (sekitar 15–25 kata total) dengan pola: kejadian konkret + risiko/konsekuensi yang belum terjawab. Contoh pola, bukan untuk disalin: 'Ponselmu berdering untuk ketiga kalinya. Nama Ibu muncul, sementara kamu sedang mengejar tenggat pekerjaan.' Jangan mulai dengan salam, perkenalan channel, 'pernahkah kamu', 'bayangkan', definisi, latar belakang, atau motivasi generik. Setelah hook, lanjutkan cerita tanpa mengulang hook. Hook wajib menjadi kalimat pertama narration dan scene pertama; salin verbatim ke field openingHook. Hook harus dibayar oleh payoff, tidak boleh menjanjikan kejadian yang tidak ada di cerita." : (isIslamicGenre ? "Gunakan struktur: (1) hook berupa dilema atau pertanyaan kehidupan yang dekat; (2) situasi nyata yang mudah dipahami; (3) konflik batin atau ujian; (4) sudut pandang dan hikmah Islami yang relevan tanpa menggurui; (5) renungan dan langkah kecil yang bisa dilakukan. Jangan mengarang dalil." : selectedGenre === "comparison" ? "Gunakan struktur VS pilihan hidup: (1) hook dilema; (2) jelaskan konteks dan siapa yang sedang memilih; (3) bandingkan opsi A dan B dengan 3-5 kriteria yang sama; (4) tunjukkan risiko dan kondisi tiap opsi; (5) simpulan bersyarat dan pertanyaan diskusi." : "Gunakan struktur cerita/analisis kehidupan: (1) hook dilema yang dekat; (2) konteks dan tekanan yang dialami; (3) akar masalah dan pilihan yang tersedia; (4) konsekuensi dari tiap pilihan; (5) sudut pandang seimbang dan langkah realistis; (6) penutup reflektif."),
    longVideo ? "ENDING DAN CTA KOMENTAR WAJIB UNTUK SEMUA CHANNEL (RC dan 3N): setelah konflik selesai dan payoff/refleksi tersampaikan, tutup dengan satu pertanyaan spesifik yang mudah dijawab dan benar-benar terkait topik. Ajak penonton menuliskan jawabannya di kolom komentar dengan kalimat natural, misalnya 'Kalau kamu di posisi itu, apa yang akan kamu pilih? Tulis alasanmu di komentar.' Untuk 3N, pertanyaan harus mengajak refleksi/hikmah atau pengalaman secara santun, tidak menghakimi, dan tidak memaksa membuka aib pribadi. Untuk RC, pertanyaan dapat berupa pilihan, pengalaman umum, atau pendapat tentang dilema. Jangan memakai CTA generik yang tidak berhubungan dengan cerita, jangan meminta subscribe di awal, dan jangan menumpuk like-subscribe-share-comment. CTA harus menjadi bagian dari narasi audio, bukan hanya teks deskripsi/metadata. Letakkan CTA sebagai kalimat terakhir dalam narration dan scene terakhir; scene terakhir harus khusus menggambarkan momen tokoh mengajak penonton berdiskusi dengan gestur natural, tanpa teks di dalam gambar. Isi endingQuestion dengan pertanyaan tersebut. Jangan memotong payoff demi CTA." : (isIslamicGenre ? "RETENTION ENDING: dua scene terakhir memberi penyelesaian emosional dan hikmah yang relevan. Jangan memaksakan twist horor atau cliffhanger. Akhiri dengan renungan atau ajakan tindakan kecil yang natural." : selectedGenre === "comparison" ? "RETENTION ENDING: simpulkan opsi mana yang lebih cocok untuk kondisi tertentu, sebutkan kapan pilihan lain lebih masuk akal, dan tutup dengan pertanyaan diskusi." : "RETENTION ENDING: tutup dengan refleksi yang manusiawi dan satu pertanyaan yang membuat penonton menimbang pilihan hidupnya sendiri. Jangan memaksakan twist horor atau moral yang menggurui."),
    longVideo ? "GAYA NARASI WAJIB: gunakan POV orang kedua yang imersif, seolah penonton sendiri sedang mengalami dilema dan berpikir keras mengambil keputusan. Sapa penonton secara natural dengan 'kamu' atau 'kita'; gunakan situasi sehari-hari yang membuat penonton merasa, 'ini gue banget'. Untuk topik perbandingan seperti KPR vs ngontrak, jangan membuat tokoh fiktif bernama Maya atau menceritakan orang lain dari sudut pandang orang ketiga. Bangun skenario langsung: 'Bayangkan kamu punya penghasilan sekian. Kamu ingin punya rumah, tapi cicilan membuatmu ragu...' Ajak penonton menimbang pilihan bersama narator, ungkap konsekuensi tiap opsi, lalu beri kesimpulan berdasarkan kondisi yang berbeda. Hindari gaya artikel, laporan, ceramah, atau presenter yang hanya membacakan data. Tetap akurat: angka harus disertai asumsi yang jelas, jangan mengarang pengalaman pribadi seolah fakta nyata. NASKAH HARUS RINGKAS: setiap kalimat membawa informasi, emosi, atau keputusan baru; hapus basa-basi, pengulangan, penjelasan yang sudah jelas, dan transisi panjang. Pilih hanya 3–4 poin paling penting yang benar-benar menjawab pertanyaan penonton; jangan membuat daftar terlalu panjang. RETENTION & PACING: buka dengan hook 5–15 detik, lalu langsung ke inti. Untuk video 8–12 menit, susun 5–7 babak yang saling berkembang. Setiap 20–30 detik berikan informasi, contoh, konsekuensi, perubahan emosi, pertanyaan terbuka, atau perubahan perspektif baru. Di sekitar menit 2, 4, 6, dan 8 hadirkan perkembangan penting agar penonton punya alasan untuk bertahan. Hindari pengulangan dan jangan membuat cliffhanger palsu. Jangan mengulang kesimpulan. Jika topik berupa perbandingan (mis. KPR vs ngontrak), bandingkan kriteria yang sama satu per satu (biaya awal, pengeluaran bulanan, risiko, fleksibilitas, hasil jangka panjang), tampilkan angka dan asumsi secara jelas, lalu simpulkan pilihan yang lebih cocok untuk kondisi tertentu. Durasi mengikuti kelengkapan materi, bukan dipaksakan mencapai batas yang diminta." : "Pastikan ada perkembangan cerita atau informasi baru setiap 10-20 detik. Dalam 3-5 detik pertama, buka dengan kejadian paling ganjil/menyeramkan atau pertanyaan yang spesifik. Hindari intro channel, salam, ajakan subscribe di awal, dan latar belakang panjang. Jangan mengulang informasi yang sudah diketahui penonton, jangan terlalu cepat mengungkap sosok/rahasia utama, dan jangan menutup cerita secara terburu-buru.",
    "Buat " + (longVideo ? sceneCount + "-" + Math.min(60, sceneCount + 4) : "6-8") + " scene" + " yang mengikuti urutan narasi. Setiap scene harus mewakili satu momen visual yang jelas dan berbeda, bukan memecah satu kalimat menjadi banyak scene. Untuk perbandingan, scene harus bergantian/berpasangan menunjukkan kedua opsi dan visual angka/konsekuensinya.",
    "Untuk topik kehidupan nyata, bedakan fakta, opini, ilustrasi, dan asumsi. Jangan mengarang sumber, tanggal, kutipan, angka cicilan, suku bunga, biaya, gaji, atau pengalaman pribadi. Jika memakai simulasi, tuliskan asumsi yang dipakai. Hindari klaim finansial, hukum, atau medis yang tidak terverifikasi.",
    "Narasi lengkap harus konsisten dengan gabungan narration pada seluruh scene. Setiap scene.narration WAJIB berupa potongan VERBATIM yang berurutan dari narration lengkap: salin kalimat persis, jangan parafrase, jangan menambah/mengurangi kata, dan jangan mengubah urutan. Scene pertama dimulai dari awal cerita dan scene terakhir berakhir di akhir cerita.",
    "Kembalikan satu objek JSON valid tanpa markdown atau code fence. Gunakan tepat struktur berikut:",
    "JSON schema: {title, description, category, disclaimer, characters: [{name, visualBible}], openingHook (1-2 kalimat pertama, verbatim dari narration), finalReveal, endingType, endingHook, endingQuestion, narration (sekitar " + minWords + "-" + maxWords + " kata), scenes: [{id, heading, narration, audioCues, visualPrompt (English, " + (longVideo ? "landscape 16:9" : "vertical portrait 9:16") + "), searchQuery, mood}]}",
    "SETIAP SCENE WAJIB MEMILIKI audioCues: array cue audio non-narasi yang benar-benar terdengar dari kejadian atau lingkungan pada adegan tersebut. Jangan hanya memberi ambience musik; catat setiap aksi yang menghasilkan suara dan tempatkan tepat pada momen visualnya. Contoh: tombol bel ditekan = doorbell, pintu diketuk = door-knock, pintu dibuka/ditutup = door-open/door-close, kendaraan melintas = car-pass/vehicle, langkah di kayu/kerikil = footsteps-wood/footsteps-gravel, notifikasi pesan = notification, panggilan masuk = phone-ringtone, hujan/petir = rain/thunder, benda pecah = glass-break. Jangan mengganti efek aksi spesifik dengan whoosh atau impact generik. Identifikasi semua aksi/benda/lingkungan yang secara wajar harus punya suara: HP berdering atau bergetar, notifikasi, alarm, ketukan/pintu dibuka/ditutup, langkah kaki/berlari, kendaraan/mesin/klakson, hujan/petir/angin, air/keran, benda jatuh/pecah, ketikan keyboard, napas/terengah, jam berdetak, keramaian, ambience ruangan, bel pintu, kunci, sakelar lampu, mobil melintas, motor, gonggongan anjing, kucing mengeong, ayam berkokok, tangisan, tawa, api menyala, tetesan air, kertas diremas, gesekan pakaian, langkah di kerikil/kayu, siulan angin, dan suara gagak sesuai cerita. Jangan menambahkan suara yang tidak terjadi. Format: audioCues: [{sound (gunakan ID yang tersedia), action (aksi konkret yang benar-benar terjadi dan harus terdengar), timing (start|middle|end), offsetSeconds (angka detik sejak awal scene; wajib diisi jika momen aksi dapat ditentukan, selain itu null), intensity (low|medium|high)}]. Setiap cue harus menyebut aksi spesifik, bukan sekadar mood. Jangan mengeluarkan cue untuk aksi yang hanya disebut sebagai kiasan/ingatan/andaian. Maksimal 4 cue per scene, tetapi jangan menghilangkan aksi penting hanya demi batas jumlah. Jika scene tidak membutuhkan efek khusus, gunakan ambience yang relevan atau array kosong. Audio cue harus mengikuti aksi spesifik, bukan sekadar kata kunci narasi.",
    "Setiap scene wajib memiliki narration dan minimal salah satu dari visualPrompt atau searchQuery.",
    "visualPrompt wajib bahasa Inggris dan memakai gaya visual berikut: " + visualStylePrompt + (longVideo ? ", landscape 16:9" : ", vertical portrait 9:16") + ", no text, no logo, no watermark. Jangan menulis prompt sebagai foto dokumenter atau gambar stok.",
    longVideo ? "Buat array characters berisi semua tokoh utama dan tokoh berulang. Setiap item wajib memiliki name dan visualBible yang konkret: rentang usia, bentuk wajah, warna kulit, rambut, bentuk tubuh, pakaian khas beserta warna, dan aksesori pembeda. Jangan hanya menulis \"pria Indonesia\" atau deskripsi generik. Setiap visualPrompt untuk scene yang menampilkan tokoh itu wajib menyebut nama tokoh dan mengulang ciri visualBible yang sama secara konsisten; jangan mengubah wajah, usia, rambut, atau pakaian antar-scene kecuali ada perubahan cerita yang eksplisit. Buat tokoh utama dan karakter penting konsisten antar-scene: pertahankan umur, bentuk wajah, rambut, pakaian, ciri fisik, dan detail penampilan yang sama saat mereka muncul kembali. Deskripsikan ciri penting tersebut di setiap visualPrompt." : "Buat karakter utama dan entitas supernatural konsisten antar-scene: pertahankan umur, bentuk wajah, rambut, pakaian, ciri fisik, dan detail penampilan yang sama saat karakter muncul kembali. Deskripsikan kembali ciri penting tersebut di setiap visualPrompt karena setiap gambar dibuat secara terpisah.",
    "Variasikan framing antar-scene (wide establishing shot, medium shot, close-up, over-the-shoulder, low angle) sesuai momen cerita. Hindari mengulang komposisi yang sama.",
    longVideo ? "Untuk video panjang Ruang Cerita, visual wajib menggambarkan kehidupan Indonesia yang realistis dan relatable: rumah kontrakan, perumahan, kantor, jalan, kendaraan, keluarga, aktivitas sehari-hari, dokumen, tagihan, dan interaksi manusia sesuai narasi. Ikuti gaya visual terpilih: " + visualStylePrompt + ". Jangan gunakan monster, hantu, simbol horor, atau suasana supernatural kecuali topik memang memerlukannya." : (isIslamicGenre ? "Gaya visual wajib premium stylized 3D cinematic animation, karakter 3D ekspresif dengan proporsi natural, lingkungan detail, pencahayaan sinematik hangat, bukan photorealistic atau live action. Hindari teks dalam gambar." : "Gaya visual wajib sinematik 3D CGI sesuai topik kehidupan sehari-hari, lingkungan Indonesia yang meyakinkan, ekspresi manusia natural, bukan kartun atau game low-poly."),
    "Topik: " + topic
  ].join("\n");

  const contents = sourceAudioBase64
    ? [{ role: "user", parts: [
        { inlineData: { mimeType: "audio/mp3", data: sourceAudioBase64 } },
        { text: prompt }
      ] }]
    : prompt;

  const response = await generateGeminiContent(ai, {
    contents,
    config: { responseMimeType: "application/json", maxOutputTokens: longVideo ? 24000 : 12000 }
  });

  const parsed = extractJson(response.text);
  const normalized = normalizeStory(parsed, topic, selectedGenre);

  if (!longVideo) {
    const words = normalized.narration.trim().split(/\\s+/).filter(Boolean).length;
    console.log("[story] Naskah Shorts diterima tanpa validasi jumlah kata: " +
      words + " kata, " + normalized.scenes.length + " scene.");
  }
  if (longVideo) {
    // Long-form uploads must end with an audience-facing question, not a generic subscribe line.
    const hasCommentCta = /(?:tulis|ceritakan|bagikan|sampaikan|jawab).{0,100}komentar|komentar.{0,100}(?:tulis|ceritakan|bagikan|sampaikan|jawab)/i.test(normalized.narration.slice(-700));
    if (!hasCommentCta) {
      const question = String(normalized.endingQuestion || "").trim().replace(/[.\s]+$/, "");
      const cta = (question && /[?؟]$/.test(question) ? question : question ? question + "?" : "Kalau kamu berada di posisi ini, apa yang akan kamu lakukan?") + " Tulis jawabanmu di komentar.";
      normalized.narration = normalized.narration.trimEnd() + "\n\n" + cta;
      const lastScene = normalized.scenes[normalized.scenes.length - 1];
      lastScene.narration = String(lastScene.narration || "").trimEnd() + " " + cta;
      lastScene.heading = lastScene.heading || "Refleksi dan ajakan berdiskusi";
    }
    console.log("[story] Long-form CTA komentar:", /komentar/i.test(normalized.narration.slice(-300)) ? "tersedia" : "perlu ditinjau");
  }
  return normalized;
}
