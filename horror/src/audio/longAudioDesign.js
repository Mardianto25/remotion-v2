import fs from "node:fs/promises";
import path from "node:path";
import { LONG_PUBLIC_DIR } from "../config.js";
import { generateMusicBed } from "./musicBed.js";
import { generateSoundAssets } from "./soundAssets.js";

export async function buildLongAudioDesign({ id, scenes, durationSeconds, genre, fps = 30, totalFrames }) {
  const audioDir = path.join(LONG_PUBLIC_DIR, id, "audio");
  const sfxDir = path.join(audioDir, "sfx");
  await fs.mkdir(sfxDir, { recursive: true });
  const musicPath = path.join(audioDir, "music-bed.wav");
  const musicInfo = await generateMusicBed({ outputPath: musicPath, durationSeconds, genre, scenes });
  const assets = await generateSoundAssets({ outputDir: sfxDir });
  const suspense = /horror|horor|mystery|misteri|thriller|suspense/i.test(String(genre || ""));
  const soundEffects = [];
  const soundBeds = [];
  const addSfx = (asset, frame, volume = 0.12) => {
    if (!assets.includes(asset)) return;
    const startFrame = Math.max(0, Math.min(totalFrames - 1, Math.round(frame)));
    if (!soundEffects.some(item => item.asset === asset && Math.abs(item.startFrame - startFrame) < Math.max(2, Math.round(fps * 0.2)))) soundEffects.push({ asset, startFrame, volume });
  };
  const addBed = (asset, startFrame, durationInFrames, volume = 0.055) => {
    if (assets.includes(asset) && durationInFrames > 0) soundBeds.push({ asset, startFrame, durationInFrames, volume });
  };
  const cueAssets = {
    "phone-ringtone": "phone-ringtone.wav", "phone-ring": "phone-ringtone.wav", ringtone: "phone-ringtone.wav", "incoming-call": "phone-ringtone.wav", "phone-vibration": "phone-vibration.wav",
    notification: "notification.wav", alarm: "alarm.wav", footsteps: "footsteps.wav",
    running: "running.wav", "door-knock": "knock.wav", "door-open": "creak.wav",
    "door-close": "door-close.wav", rain: "rain.wav", thunder: "thunder.wav",
    wind: "night-wind.wav", water: "water.wav", vehicle: "engine.wav",
    horn: "horn.wav", typing: "typing.wav", impact: "impact.wav",
    "glass-break": "glass-break.wav", heartbeat: "heartbeat.wav",
    breathing: "breathing.wav", clock: "clock.wav", crowd: "crowd.wav",
    "room-tone": "room-tone.wav", birds: "birds.wav", whoosh: "wind-hit.wav",
    doorbell: "doorbell.wav", keys: "keys.wav", "light-switch": "switch.wav",
    "car-pass": "car-pass.wav", motorcycle: "motorcycle.wav", "dog-bark": "dog-bark.wav",
    "cat-meow": "cat-meow.wav", rooster: "rooster.wav", crying: "crying.wav",
    laughter: "laughter.wav", fire: "fire.wav", "water-drip": "water-drip.wav",
    "paper-rustle": "paper-rustle.wav", "cloth-rustle": "cloth-rustle.wav",
    "footsteps-gravel": "footsteps-gravel.wav", "footsteps-wood": "footsteps-wood.wav",
    "wind-whistle": "wind-whistle.wav", "crow-caw": "crow-caw.wav"
  };
  for (let index = 0; index < scenes.length; index++) {
    const scene = scenes[index];
    const text = [scene.heading, scene.narration, scene.mood].join(" ").toLowerCase();
    const start = scene.startFrame;
    const middle = start + Math.round(scene.durationInFrames * 0.5);
    const timingFrame = timing => timing === "end" ? start + scene.durationInFrames - Math.round(fps * 0.5) : timing === "middle" ? middle : start + Math.round(fps * 0.2);
    for (const cue of (Array.isArray(scene.audioCues) ? scene.audioCues : [])) {
      const asset = cueAssets[String(cue.sound || "").toLowerCase()];
      if (!asset) {
        console.warn("[audio] SFX cue tidak dikenal:", cue.sound, "| aksi:", cue.action || "(tanpa deskripsi)", "| scene:", scene.id);
        continue;
      }
      const intensity = String(cue.intensity || "medium").toLowerCase();
      const volume = intensity === "high" ? 0.20 : intensity === "low" ? 0.055 : 0.11;
      if (asset === "rain.wav" || asset === "night-wind.wav" || asset === "birds.wav" || asset === "crowd.wav" || asset === "room-tone.wav" || asset === "fire.wav") {
        addBed(asset, start, scene.durationInFrames, volume);
      } else {
        const hasExplicitOffset = cue.offsetSeconds !== null && cue.offsetSeconds !== undefined && cue.offsetSeconds !== "";
        const explicitOffset = hasExplicitOffset ? Number(cue.offsetSeconds) : NaN;
        const frame = Number.isFinite(explicitOffset) && explicitOffset >= 0
          ? start + Math.min(explicitOffset, Math.max(0, scene.durationInFrames / fps - 0.15)) * fps
          : timingFrame(cue.timing);
        addSfx(asset, frame, volume);
      }
    }
    const cueSounds = new Set((Array.isArray(scene.audioCues) ? scene.audioCues : []).map(cue => String(cue.sound || "").toLowerCase()));
    const has = (...names) => names.some(name => cueSounds.has(name));
    const sfx = (sound, asset, volume = 0.11, timing = middle) => {
      if (!has(sound) && assets.includes(asset)) addSfx(asset, timing, volume);
    };
    const bed = (sound, asset, volume = 0.05) => {
      if (!has(sound) && assets.includes(asset)) addBed(asset, start, scene.durationInFrames, volume);
    };
    // Fallback detection: cover audible actions even when the story model omitted audioCues.
    if (/alarm berbunyi|jam alarm|alarm menyala|alarm berbunyi|terbangun karena alarm/.test(text)) sfx("alarm", "alarm.wav", 0.16, start + Math.round(fps * 0.25));
    if (/panggilan masuk|telepon masuk|ponsel berdering|hp berdering|telepon berdering|nada dering|dering telepon/.test(text)) sfx("phone-ringtone", "phone-ringtone.wav", 0.19, start + Math.round(fps * 0.2));
    if (/(?:ponsel|hp|handphone|smartphone|telepon).{0,35}(?:bergetar|bervibrasi)|(?:bergetar|getaran).{0,25}(?:ponsel|hp|telepon)/.test(text)) sfx("phone-vibration", "phone-vibration.wav", 0.13, start + Math.round(fps * 0.2));
    if (/notifikasi masuk|pesan masuk|chat masuk|pesan baru|bunyi notifikasi|notifikasi berbunyi/.test(text)) sfx("notification", "notification.wav", 0.11);
    if (/bel pintu|bel rumah|menekan bel|bel berbunyi/.test(text)) sfx("doorbell", "doorbell.wav", 0.14);
    if (/mengetuk pintu|ketukan pintu|pintu diketuk|ketukan terdengar/.test(text)) sfx("door-knock", "knock.wav", 0.13);
    if (/pintu terbuka|membuka pintu|gagang pintu diputar/.test(text)) sfx("door-open", "creak.wav", 0.11);
    if (/pintu tertutup|menutup pintu|pintu dibanting/.test(text)) sfx("door-close", "door-close.wav", 0.14);
    if (/berlari|lari terburu|berlari menuju|langkah kaki berlari/.test(text)) sfx("running", "running.wav", 0.13);
    else if (/melangkah|berjalan|langkah kaki|menyusuri lorong|berjalan menuju/.test(text)) {
      const gravel = /kerikil|pasir|jalan berbatu/.test(text);
      const wood = /lantai kayu|papan kayu|tangga kayu/.test(text);
      sfx(gravel ? "footsteps-gravel" : wood ? "footsteps-wood" : "footsteps", gravel ? "footsteps-gravel.wav" : wood ? "footsteps-wood.wav" : "footsteps.wav", 0.09);
    }
    if (/hujan turun|hujan deras|gerimis|rintik hujan/.test(text)) bed("rain", "rain.wav", 0.065);
    if (/petir menyambar|suara petir|guntur menggelegar/.test(text)) sfx("thunder", "thunder.wav", 0.16);
    if (/angin bertiup|hembusan angin|angin berdesir/.test(text)) bed("wind", "night-wind.wav", 0.04);
    if (/siulan angin|angin bersiul/.test(text)) sfx("wind-whistle", "wind-whistle.wav", 0.07);
    if (/air mengalir|keran dibuka|mencuci tangan|membasuh|wudu|wudhu|menuangkan air/.test(text)) sfx("water", "water.wav", 0.10);
    if (/tetesan air|air menetes|keran bocor/.test(text)) sfx("water-drip", "water-drip.wav", 0.10);
    if (/mesin mobil menyala|mesin kendaraan|mobil dinyalakan|suara mesin/.test(text)) sfx("vehicle", "engine.wav", 0.10);
    if (/mobil melintas|kendaraan melaju|mobil lewat/.test(text)) sfx("car-pass", "car-pass.wav", 0.12);
    if (/motor melintas|sepeda motor|motor dinyalakan/.test(text)) sfx("motorcycle", "motorcycle.wav", 0.12);
    if (/klakson|membunyikan klakson/.test(text)) sfx("horn", "horn.wav", 0.13);
    if (/mengetik|keyboard|menekan tombol keyboard/.test(text)) sfx("typing", "typing.wav", 0.08);
    if (/kaca pecah|gelas pecah|piring pecah|memecahkan kaca/.test(text)) sfx("glass-break", "glass-break.wav", 0.16);
    if (/jantung berdegup|detak jantung|jantung berdebar/.test(text)) sfx("heartbeat", "heartbeat.wav", 0.09);
    if (/napas terengah|terengah-engah|menarik napas|menghela napas|bernapas berat/.test(text)) sfx("breathing", "breathing.wav", 0.08);
    if (/jam berdetak|detik jam|jam dinding berdetak|jarum jam bergerak/.test(text)) sfx("clock", "clock.wav", 0.07);
    if (/kerumunan|orang-orang ramai|suasana pasar|suara penonton|riuh rendah/.test(text)) bed("crowd", "crowd.wav", 0.05);
    if (/suasana ruangan|ruangan sunyi|dengung ruangan/.test(text)) bed("room-tone", "room-tone.wav", 0.025);
    if (/burung berkicau|kicauan burung|ayam berkokok/.test(text)) bed("birds", "birds.wav", 0.04);
    if (/gonggongan anjing|anjing menggonggong/.test(text)) sfx("dog-bark", "dog-bark.wav", 0.12);
    if (/kucing mengeong|suara kucing/.test(text)) sfx("cat-meow", "cat-meow.wav", 0.10);
    if (/ayam berkokok/.test(text)) sfx("rooster", "rooster.wav", 0.09);
    if (/gagak berkaok|suara gagak/.test(text)) sfx("crow-caw", "crow-caw.wav", 0.10);
    if (/menangis|terisak|isak tangis/.test(text)) sfx("crying", "crying.wav", 0.08);
    if (/tertawa|terbahak|tawa terdengar/.test(text)) sfx("laughter", "laughter.wav", 0.08);
    if (/api berkobar|kayu terbakar|suara api|perapian menyala/.test(text)) bed("fire", "fire.wav", 0.04);
    if (/kunci beradu|mengambil kunci|kunci diputar/.test(text)) sfx("keys", "keys.wav", 0.08);
    if (/menyalakan lampu|mematikan lampu|sakelar ditekan/.test(text)) sfx("light-switch", "switch.wav", 0.08);
    if (/kertas diremas|membalik halaman|kertas dibuka|lembaran kertas/.test(text)) sfx("paper-rustle", "paper-rustle.wav", 0.07);
    if (/pakaian bergesekan|kain bergesek|baju berdesir/.test(text)) sfx("cloth-rustle", "cloth-rustle.wav", 0.06);
    if (suspense && index > 0 && index < scenes.length - 1 && /sosok muncul|bayangan muncul|tiba-tiba terlihat|wajah terungkap/.test(text)) sfx("impact", "impact.wav", 0.13);
  }
  if (suspense) addBed("drone.wav", 0, totalFrames, 0.05);
  soundEffects.sort((a, b) => a.startFrame - b.startFrame);
  const publicPrefix = path.basename(LONG_PUBLIC_DIR);
  return {
    sfxPrefix: publicPrefix + "/" + id + "/audio/sfx",
    musicBed: { asset: publicPrefix + "/" + id + "/audio/music-bed.wav", volume: suspense ? 0.17 : 0.19, style: musicInfo.style },
    soundEffects,
    soundBeds
  };
}
