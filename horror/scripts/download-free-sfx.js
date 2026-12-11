import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { LONG_PUBLIC_DIR } from "../src/config.js";

const outputDir = path.join(LONG_PUBLIC_DIR, process.argv[2] || "long-video", "audio", "sfx");
const base = "https://raw.githubusercontent.com/Robj1925/free-sfx-library/main/";
const files = {
  "doorbell.wav": "sounds/sfx-kit/everyday-props/props-doorbell.wav",
  "door-close.wav": "sounds/jinglescript-sfx/door-close-1.wav",
  "creak.wav": "sounds/plinkfx/mechanic/door-open-1.wav",
  "footsteps.wav": "sounds/jinglescript-sfx/footstep-concrete.wav",
  "footsteps-wood.wav": "sounds/jinglescript-sfx/footstep-wood-1.wav",
  "footsteps-gravel.wav": "sounds/jinglescript-sfx/footstep-concrete.wav",
  "paper-rustle.wav": "sounds/sfx-kit/foley/foley-paper-slide.wav",
  "water-drip.wav": "sounds/jinglescript-sfx/water-drop.wav",
  "cloth-rustle.wav": "sounds/jinglescript-sfx/cloth-1.wav",
  "glass-break.wav": "sounds/sfx-kit/foley/foley-glass-touch.wav",
  "phone-ringtone.wav": "sounds/sfx-kit/phone/phone-ring-classic.wav",
  "phone-vibration.wav": "sounds/sfx-kit/phone/phone-vibrate-table.wav",
  "notification.wav": "sounds/sfx-kit/notifications/notification-message-in-soft.wav",
  "typing.wav": "sounds/sfx-kit/keyboard/keyboard-typing-quick-medium.wav",
  "knock.wav": "sounds/sfx-kit/notifications/notification-failure-knock.wav",
  "thunder.wav": "sounds/sfx-kit/cinematic-hits/cinematic-thunder-big.wav",
  "rain.wav": "sounds/plinkfx/nature/rain-loop-1.wav",
  "night-wind.wav": "sounds/redeclipse-ambience/eerie_wind.ogg",
  "fire.wav": "sounds/redeclipse-ambience/fire_loop.ogg",
  "breathing.wav": "sounds/lavender-cc0-sounds/BB_2HTC Samples Vol 4/Weird/2022-04-16 Triple-C THICCC - Heavy Breathing.wav",
  "room-tone.wav": "sounds/barty-motion-graphics/ambience/fs-329533-room-tone-in-an-apartment-livi.ogg"
};
await fs.mkdir(outputDir, { recursive: true });
const convert = (input, output) => new Promise((resolve, reject) => {
  const p = spawn("ffmpeg", ["-y", "-i", input, "-ar", "44100", "-ac", "2", output], { stdio: "inherit" });
  p.on("error", reject); p.on("close", code => code === 0 ? resolve() : reject(new Error("ffmpeg conversion failed: " + input)));
});
for (const [name, relative] of Object.entries(files)) {
  const target = path.join(outputDir, name);
  try { const st = await fs.stat(target); if (st.size > 2048) continue; } catch {}
  const response = await fetch(base + relative);
  if (!response.ok) throw new Error("SFX download failed " + response.status + ": " + relative);
  const temp = target + ".source";
  await fs.writeFile(temp, Buffer.from(await response.arrayBuffer()));
  await convert(temp, target);
  await fs.rm(temp, { force: true });
  console.log("[SFX CC0] downloaded", name);
}
console.log("[SFX CC0] ready:", Object.keys(files).length, "selected assets");
