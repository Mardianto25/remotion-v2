import { GoogleGenAI } from "@google/genai";
import { readFileSync } from "node:fs";
import { CHANNEL_NAME, config } from "../config.js";
import { generateGeminiContent } from "./geminiFallback.js";

const YOUTUBE_SEO_SKILL_URL = new URL("../../../.agents/skills/youtube-seo-packaging/SKILL.md", import.meta.url);

function loadYoutubeSeoSkill() {
  const markdown = readFileSync(YOUTUBE_SEO_SKILL_URL, "utf8");
  const section = markdown.match(/## Runtime prompt rules\s+([\s\S]*?)(?:\n## |$)/);
  return section ? section[1].trim() : markdown.replace(/^---\\r?\\n[\\s\\S]*?\\r?\\n---\\r?\\n/, "").trim();
}

function cleanThumbnailText(value, fallback = "") {
  const clean = input => String(input || "")
    .replace(/\b(?:youtube|shorts?|videos?|episodes?|eps|subscribe)\b/gi, " ")
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4)
    .join(" ")
    .slice(0, 28);
  return clean(value) || clean(fallback) || "CERITA MENEGANGKAN";
}

function parseJson(text) {
  const clean = String(text || "").replace(/^\x60{3}json\s*/i, "").replace(/\s*\x60{3}$/, "").trim();
  try { return JSON.parse(clean); } catch {
    const start = clean.indexOf("{");
    const end = clean.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("Gemini tidak mengembalikan JSON metadata SEO.");
    return JSON.parse(clean.slice(start, end + 1));
  }
}

function fallbackSeo(story, topic, isLong = false) {
  const genre = String(story.genre || story.category || process.env.STORY_GENRE || "storytelling");
  const baseTitle = String(story.title || topic || "Cerita " + genre).trim();
  const episodePrefix = Number.isInteger(Number(story.episodeNumber)) && Number(story.episodeNumber) > 0 ? "EPS " + String(Number(story.episodeNumber)).padStart(2, "0") + " | " : "";
  const title = (episodePrefix + baseTitle).slice(0, isLong ? 90 : 60);
  const tags = ["cerita " + genre, "storytelling Indonesia", "cerita Indonesia", "Ruang Cerita Indonesia", isLong ? "video cerita panjang" : "video shorts"];
  const hashtags = isLong ? ["#CeritaIndonesia", "#Storytelling", "#" + genre.replace(/[^\p{L}\p{N}]/gu, "")] : ["#CeritaIndonesia", "#Shorts", "#" + genre.replace(/[^\p{L}\p{N}]/gu, "")];
  const scenePrompt = Array.isArray(story.scenes) ? story.scenes.slice(0, 2).map(x => x.visualPrompt || x.heading).filter(Boolean).join("; ") : "";
  const description = [
    String(story.description || ("Sebuah cerita " + genre + ": " + title + ".")).trim(),
    "",
    story.disclaimer || "Cerita ini merupakan fiksi dan dramatisasi untuk hiburan.",
    "",
    "Ikuti " + CHANNEL_NAME + " untuk storytelling, cerita, dan konten menarik lainnya.",
    "",
    hashtags.join(" ")
  ].join("\n").slice(0, 4900);
  return {
    title, contentId: story.contentId || null, format: isLong ? "long" : "shorts", titleAlternatives: [], selectionReason: "Metadata dibuat menggunakan template lokal karena Gemini API sedang mencapai kuota.",
    description, hashtags, tags, thumbnailText: String(story.thumbnailHook || story.openingHook || story.narration || baseTitle).split(/[.!?\n]/)[0].split(/\s+/).slice(0, 4).join(" ").slice(0, 28),
    thumbnailPrompt: "Cinematic " + genre + " story cover image, " + (isLong ? "landscape 16:9" : "portrait vertical 9:16") + ", visual style consistent with the selected episode style. " + (scenePrompt || title) + ". One clear focal subject, genre-appropriate atmosphere, dramatic cinematic lighting, empty space for thumbnail text, no text, no logo, no watermark."
  };
}

export async function generateSeo(story, topic, options = {}) {
  const isLong = options.format === "long";
  const ai = new GoogleGenAI({ apiKey: config.geminiApiKey });
  const genre = String(story.genre || story.category || process.env.STORY_GENRE || "storytelling");
  const seoSkill = loadYoutubeSeoSkill();
  const prompt = `YOUTUBE SEO SKILL WAJIB DIIKUTI:\n${seoSkill}${process.env.THUMBNAIL_PACKAGING_REQUIREMENT ? "\\n\\nWORKFLOW THUMBNAIL REQUIREMENT (3N04):\\n" + process.env.THUMBNAIL_PACKAGING_REQUIREMENT : ""}\n\nAnda adalah YouTube packaging agent senior untuk channel Indonesia "${CHANNEL_NAME}". Tugas Anda bukan sekadar mengisi SEO, tetapi memilih kemasan video yang paling membuat penonton target ingin mengeklik tanpa menipu.
Genre konten: ${genre}. Analisis keseluruhan premis, konflik, emosi, lokasi, dan payoff cerita. Jangan otomatis memakai keyword horor jika genre bukan horor. Buat 5 kandidat judul dengan sudut yang benar-benar berbeda, lalu nilai rasa penasaran, kejelasan konflik, relevansi dengan payoff, naturalitas bahasa Indonesia, dan potensi terbaca di layar HP. Kembalikan 1 judul utama dan 4 alternatif terbaik. Variasikan pola: POV imersif, pertanyaan tajam, konsekuensi, misteri, atau dilema. Jangan semua judul diawali "POV". Hindari judul generik, clickbait palsu, pengulangan makna, dan memaksakan pesan Islami/renungan bila isi cerita bukan tentang itu.
${isLong ? "Buat packaging untuk video panjang YouTube standar, bukan Shorts. Pilih judul natural maksimal 90 karakter yang spesifik, memancing rasa ingin tahu, mengangkat konflik/dilema atau konsekuensi utama, dan memberi alasan kuat untuk menonton tanpa clickbait palsu. Jangan membocorkan jawaban atau twist di judul. Buat hook thumbnail tepat 2-4 kata, singkat, emosional, konkret, melengkapi judul (bukan mengulangnya), terbaca di layar HP, dan menimbulkan pertanyaan. Hindari kalimat panjang, kata abstrak, tanda baca berlebihan, serta mengulang kata utama judul. ThumbnailPrompt wajib menjelaskan satu komposisi landscape 16:9 yang mudah dipahami dalam satu detik: satu focal point besar, ekspresi/objek utama jelas, konflik visual spesifik dari cerita, kontras foreground-background kuat, latar sederhana, dan ruang kosong yang benar-benar bersih untuk overlay teks di sisi kiri. Subjek utama ditempatkan besar di sisi kanan. Jangan menaruh wajah, tangan, objek penting, lampu terang, atau detail ramai di area teks. Jangan minta model menggambar teks, huruf, angka, logo, watermark, UI, atau tulisan apa pun. Jika topik membandingkan dua pilihan (misalnya KPR vs ngontrak), wajib instruksikan split-screen vertikal 50:50: sisi kiri menggambarkan pilihan pertama dengan objek khas, sisi kanan pilihan kedua dengan objek khas yang kontras, keduanya seimbang dan langsung terbaca dalam satu detik; jangan gabungkan dua pilihan menjadi satu adegan." : "Buat packaging khusus YouTube Shorts, bukan video panjang. Pilih judul yang terasa natural di feed Shorts, maksimal 60 karakter, langsung mengangkat konflik atau konsekuensi paling menarik dari cerita, memancing rasa ingin tahu tanpa clickbait palsu. Buat hook cover 2-4 kata yang singkat, spesifik, emosional, dan menimbulkan pertanyaan di benak penonton; jangan mengulang judul, jangan membocorkan twist, dan hindari frasa generik. Optimalkan CTR Shorts melalui satu momen konflik/emosi yang terbaca dalam 1 detik, wajah/aksi tokoh besar dan jelas, satu focal subject, siluet kuat, kontras foreground-background, serta komposisi portrait 9:16 yang aman untuk layar HP. Hook harus melengkapi judul, bukan menyalinnya. DILARANG memakai kata/label platform atau format seperti YouTube, Shorts, video, episode, EPS, subscribe; thumbnailText wajib berupa hook cerita yang spesifik, bukan nama platform atau format konten."}
${isLong ? "Judul maksimal 90 karakter untuk video panjang." : "Judul maksimal 60 karakter agar ringkas di feed Shorts."} Pilih judul spesifik dan memancing rasa ingin tahu sesuai konflik cerita. Hindari judul generik, keyword stuffing, kapital berlebihan, dan clickbait yang tidak dibayar oleh isi cerita. Jangan mengklaim kisah nyata atau fakta yang tidak didukung materi.
Deskripsi 2-3 paragraf: kalimat pembuka kuat dan memuat keyword utama secara alami, ringkasan singkat tanpa membocorkan twist, konteks legenda/fiksi bila relevan, ajakan subscribe yang tidak berlebihan.
Hashtags 3-5 buah. Tags 10-18 keyword pendek yang benar-benar relevan.
Kembalikan JSON valid saja dengan struktur:
{"title":"judul terpilih","titleAlternatives":["alternatif 1","alternatif 2","alternatif 3","alternatif 4"],"selectionReason":"alasan singkat pemilihan judul","description":"...","hashtags":["#..."],"tags":["..."],"thumbnailText":"2-4 kata","thumbnailPrompt":"English image generation prompt"}
Topik: ${topic}
Judul cerita: ${story.title}
Ringkasan: ${story.description || ""}
Disclaimer: ${story.disclaimer || ""}
Naskah: ${String(story.narration || "").slice(0, 9000)}`;
  let value;
  try {
    const response = await generateGeminiContent(ai, {
      contents: prompt,
      config: { responseMimeType: "application/json" }
    });
    value = parseJson(response.text);
  } catch (error) {
    console.warn("[seo] Gemini tidak tersedia/kuota habis. Menggunakan metadata lokal:", error.message);
    return fallbackSeo(story, topic, isLong);
  }
  const baseTitle = String(value.title || story.title || topic).trim();
  const episodePrefix = Number.isInteger(Number(story.episodeNumber)) && Number(story.episodeNumber) > 0 ? "EPS " + String(Number(story.episodeNumber)).padStart(2, "0") + " | " : "";
  const title = (episodePrefix + baseTitle).slice(0, isLong ? 90 : 60);
  const hashtags = [...new Set((Array.isArray(value.hashtags) ? value.hashtags : []).map(x => String(x).trim().replace(/\s+/g, "")).filter(x => /^#[\p{L}\p{N}_]+$/u.test(x)))].slice(0, 5);
  const uniqueTags = [...new Set((Array.isArray(value.tags) ? value.tags : []).map(x => String(x).trim()).filter(Boolean))].slice(0, 18);
  const tags = [];
  let tagLength = 0;
  for (const tag of uniqueTags) {
    const extra = tag.length + (tags.length ? 1 : 0);
    if (tagLength + extra > 480) continue;
    tags.push(tag);
    tagLength += extra;
  }
  const baseDescription = String(value.description || story.description || "");
  const disclaimer = story.disclaimer || "Sebagian bagian cerita dapat berupa legenda atau dramatisasi.";
  const description = [baseDescription, "", disclaimer, "", `Ikuti ${CHANNEL_NAME} untuk cerita dan konten menarik lainnya.`, "", hashtags.join(" ")].join("\n").slice(0, 4900);
  const thumbnailText = String(value.thumbnailText || title).trim().split(/\s+/).slice(0, 4).join(" ").slice(0, 28);
  return {
    title, contentId: story.contentId || null, format: isLong ? "long" : "shorts", titleAlternatives: Array.isArray(value.titleAlternatives) ? [...new Set(value.titleAlternatives.map(x => String(x).trim()).filter(x => x && x.toLowerCase() !== title.toLowerCase()))].slice(0, 4) : [],
    selectionReason: String(value.selectionReason || ""),
    description, hashtags, tags, thumbnailText,
    thumbnailPrompt: String(value.thumbnailPrompt || "")
  };
}
