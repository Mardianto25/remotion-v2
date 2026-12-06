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
    if (!soundEffects.some(item => item.asset === asset && Math.abs(item.startFrame - startFrame) < fps * 2)) soundEffects.push({ asset, startFrame, volume });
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
      if (!asset) continue;
      const intensity = String(cue.intensity || "medium").toLowerCase();
      const volume = intensity === "high" ? 0.22 : intensity === "low" ? 0.07 : 0.13;
      if (asset === "rain.wav" || asset === "night-wind.wav" || asset === "birds.wav" || asset === "crowd.wav" || asset === "room-tone.wav" || asset === "fire.wav") {
        addBed(asset, start, scene.durationInFrames, volume);
      } else {
        addSfx(asset, timingFrame(cue.timing), volume);
      }
    }
    if (/alarm|terbangun|bangun tidur|jam berbunyi|alarm berbunyi/.test(text)) addSfx("alarm.wav", start + Math.round(fps * 0.25), 0.16);
    const incomingCall = /(?:telepon|ponsel|hp|handphone|smartphone|telepon genggam).{0,45}(?:berdering|dering|berbunyi|bergetar|bunyi|panggilan masuk|telepon masuk|layar panggilan)|(?:panggilan masuk|telepon masuk|ponsel berdering|hp berdering|telepon berdering)/.test(text);
    const phoneVibrates = /(?:ponsel|hp|handphone|smartphone|telepon).{0,35}(?:bergetar|bervibrasi)|(?:bergetar|getaran).{0,25}(?:ponsel|hp|telepon)/.test(text);
    if (incomingCall) addSfx("phone-ringtone.wav", start + Math.round(fps * 0.2), 0.19);
    if (phoneVibrates) addSfx("phone-vibration.wav", start + Math.round(fps * 0.2), 0.13);
    if (/wudu|air mengalir|membasuh|keran|mencuci/.test(text)) addSfx("water.wav", middle, 0.10);
    if (/burung|fajar|subuh|pagi|ayam berkokok/.test(text)) addBed("birds.wav", start, scene.durationInFrames, 0.05);
    if (/hujan|gerimis|petir/.test(text)) addBed("rain.wav", start, scene.durationInFrames, 0.065);
    if (/angin|malam|sunyi|hening/.test(text)) addBed("night-wind.wav", start, scene.durationInFrames, 0.04);
    if (/langkah|berjalan|menuju|melangkah/.test(text)) addSfx("footsteps.wav", middle, 0.08);
    if (/detak|jantung|cemas|takut|panik|khawatir/.test(text)) addSfx("heartbeat.wav", middle, 0.09);
    if (/pintu|mengetuk|ketukan/.test(text)) addSfx("knock.wav", middle, 0.12);
    if (/jam dinding|jam menunjukkan|waktu menunjukkan/.test(text)) addSfx("clock.wav", middle, 0.07);
    if (/notifikasi|pesan masuk|chat masuk|pesan baru|layar menyala|ponsel bergetar|hp bergetar|getaran ponsel/.test(text)) addSfx("notification.wav", middle, 0.11);
    if (suspense && index > 0 && index < scenes.length - 1 && /sosok|bayangan|muncul|terungkap|tiba-tiba|ternyata/.test(text)) addSfx("impact.wav", middle, 0.13);
  }
  if (suspense) addBed("drone.wav", 0, totalFrames, 0.05);
  soundEffects.sort((a, b) => a.startFrame - b.startFrame);
  return {
    sfxPrefix: "long-video/" + id + "/audio/sfx",
    musicBed: { asset: "long-video/" + id + "/audio/music-bed.wav", volume: suspense ? 0.17 : 0.19, style: musicInfo.style },
    soundEffects,
    soundBeds
  };
}
