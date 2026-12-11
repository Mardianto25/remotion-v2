import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { copyFile, stat } from "node:fs/promises";
import { AUDIO_DIR } from "../config.js";

const DEFAULT_OUTPUT_DIR = path.join(AUDIO_DIR, "sfx");
const assets = [
  ["drone.wav", "sine=frequency=52:duration=10", "volume=0.22,lowpass=f=180"],
  ["night-wind.wav", "anoisesrc=color=pink:duration=10", "lowpass=f=520,volume=0.12,tremolo=f=0.18:d=0.55"],
  ["rain.wav", "anoisesrc=color=white:duration=10", "highpass=f=900,lowpass=f=6500,volume=0.09"],
  ["suspense.wav", "sine=frequency=78:duration=10", "volume=0.18,tremolo=f=2.2:d=0.65,lowpass=f=260"],
  ["climax.wav", "anoisesrc=color=pink:duration=10", "lowpass=f=1000,volume=0.2,tremolo=f=5:d=0.35"],
  ["knock.wav", "sine=frequency=95:duration=0.75", "volume=0.8,afade=t=out:st=0.12:d=0.63"],
  ["footsteps.wav", "anoisesrc=color=brown:duration=1.5", "highpass=f=80,lowpass=f=260,volume=0.55,afade=t=out:st=0.8:d=0.7"],
  ["creak.wav", "sine=frequency=240:duration=1.8", "volume=0.45,vibrato=f=4:d=0.7,afade=t=out:st=0.8:d=1"],
  ["heartbeat.wav", "sine=frequency=58:duration=1.6", "volume=0.7,tremolo=f=1.2:d=0.85,afade=t=out:st=1:d=0.6"],
  ["impact.wav", "anoisesrc=color=brown:duration=1.2", "lowpass=f=180,volume=0.85,afade=t=out:st=0.08:d=1.1"],
  ["wind-hit.wav", "anoisesrc=color=pink:duration=2.2", "highpass=f=120,lowpass=f=1800,volume=0.5,afade=t=in:st=0:d=0.2,afade=t=out:st=0.8:d=1.4"],
  // Procedural tonal approximations; these are stylized effects, not recordings.
  ["gamelan.wav", "aevalsrc=0.22*sin(2*PI*440*t)*exp(-3*t)+0.13*sin(2*PI*660*t)*exp(-4*t)+0.08*sin(2*PI*880*t)*exp(-5*t):s=44100:d=3.2", "afade=t=out:st=2.2:d=1"],
  ["gong.wav", "aevalsrc=0.30*sin(2*PI*110*t)*exp(-1.2*t)+0.18*sin(2*PI*164*t)*exp(-1.6*t)+0.10*sin(2*PI*221*t)*exp(-2*t):s=44100:d=4.5", "afade=t=out:st=3:d=1.5"],
  ["shriek.wav", "aevalsrc=0.24*sin(2*PI*(620*t-95*t*t))*if(lt(t\\,0.12)\\,t/0.12\\,exp(-1.25*(t-0.12))):s=44100:d=2.1", "highpass=f=350,lowpass=f=3200,afade=t=out:st=1.1:d=1"],
  ["gasp.wav", "anoisesrc=color=pink:duration=0.8", "highpass=f=450,lowpass=f=2600,volume=0.55,afade=t=in:st=0:d=0.04,afade=t=out:st=0.25:d=0.5"],
  ["breathing.wav", "anoisesrc=color=pink:duration=2.4", "highpass=f=180,lowpass=f=1100,volume=0.24,tremolo=f=0.7:d=0.85"],
  ["whisper.wav", "anoisesrc=color=pink:duration=1.8", "highpass=f=700,lowpass=f=4200,volume=0.16,tremolo=f=13:d=0.7"],
  ["alarm.wav", "sine=frequency=880:duration=1.1", "volume=0.32,afade=t=out:st=0.85:d=0.25"],
  ["water.wav", "anoisesrc=color=white:duration=5", "highpass=f=500,lowpass=f=5000,volume=0.12,tremolo=f=0.35:d=0.25"],
  ["birds.wav", "sine=frequency=2100:duration=10", "volume=0.015,tremolo=f=0.7:d=0.8"],
  ["clock.wav", "aevalsrc=0.35*sin(2*PI*1200*t)*exp(-38*mod(t\\,1)):s=44100:d=10", "highpass=f=500,volume=0.35"],
  ["notification.wav", "sine=frequency=1046:duration=0.32", "volume=0.3,afade=t=out:st=0.12:d=0.2"],
  ["phone-ringtone.wav", "aevalsrc=(0.20*sin(2*PI*440*t)+0.20*sin(2*PI*480*t))*if(lt(mod(t\\,2.0)\\,1.15)\\,1\\,0):s=44100:d=5.0", "volume=0.75,afade=t=in:st=0:d=0.02,afade=t=out:st=4.5:d=0.45"],
  ["phone-vibration.wav", "anoisesrc=color=brown:duration=0.65", "lowpass=f=240,volume=0.7,tremolo=f=24:d=0.9,afade=t=out:st=0.35:d=0.3"],
  ["running.wav", "anoisesrc=color=brown:duration=1.5", "highpass=f=90,lowpass=f=500,volume=0.65,tremolo=f=5:d=0.7,afade=t=out:st=1:d=0.5"],
  ["door-close.wav", "anoisesrc=color=brown:duration=0.65", "lowpass=f=280,volume=0.8,afade=t=out:st=0.08:d=0.55"],
  ["thunder.wav", "anoisesrc=color=pink:duration=3.5", "lowpass=f=220,volume=0.8,afade=t=in:st=0:d=0.1,afade=t=out:st=1.5:d=2"],
  ["engine.wav", "sine=frequency=72:duration=5", "lowpass=f=180,volume=0.35,tremolo=f=8:d=0.25"],
  ["horn.wav", "sine=frequency=390:duration=0.8", "volume=0.65,afade=t=out:st=0.45:d=0.35"],
  ["typing.wav", "anoisesrc=color=white:duration=1.2", "highpass=f=1800,lowpass=f=6500,volume=0.5,tremolo=f=12:d=0.8"],
  ["glass-break.wav", "anoisesrc=color=white:duration=1.1", "highpass=f=1200,volume=0.7,afade=t=out:st=0.25:d=0.8"],
  ["crowd.wav", "anoisesrc=color=pink:duration=10", "highpass=f=250,lowpass=f=1800,volume=0.10,tremolo=f=0.3:d=0.25"],
  ["room-tone.wav", "anoisesrc=color=pink:duration=10", "lowpass=f=420,volume=0.035"],

  ["doorbell.wav", "sine=frequency=880:duration=0.9", "volume=0.55,tremolo=f=3:d=0.4,afade=t=out:st=0.55:d=0.35"],
  ["keys.wav", "anoisesrc=color=white:duration=0.8", "highpass=f=1800,lowpass=f=8500,volume=0.38,tremolo=f=18:d=0.8"],
  ["switch.wav", "anoisesrc=color=white:duration=0.16", "highpass=f=900,lowpass=f=6000,volume=0.55,afade=t=out:st=0.04:d=0.12"],
  ["car-pass.wav", "anoisesrc=color=pink:duration=3.5", "highpass=f=90,lowpass=f=1200,volume=0.5,tremolo=f=0.7:d=0.9,afade=t=in:st=0:d=0.5,afade=t=out:st=2:d=1.3"],
  ["motorcycle.wav", "sine=frequency=95:duration=3.2", "lowpass=f=500,volume=0.5,tremolo=f=18:d=0.45,afade=t=out:st=2:d=1.2"],
  ["dog-bark.wav", "aevalsrc=0.30*sin(2*PI*(180+90*sin(2*PI*7*t))*t)*exp(-2*t):s=44100:d=0.65", "lowpass=f=1200,volume=0.8"],
  ["cat-meow.wav", "aevalsrc=0.22*sin(2*PI*(520-180*t)*t)*exp(-1.4*t):s=44100:d=1.2", "highpass=f=250,lowpass=f=2200,volume=0.65"],
  ["rooster.wav", "aevalsrc=0.2*sin(2*PI*(500+220*sin(2*PI*3*t))*t)*exp(-0.5*t):s=44100:d=1.8", "highpass=f=250,lowpass=f=2400,volume=0.55"],
  ["crying.wav", "anoisesrc=color=pink:duration=2.8", "highpass=f=350,lowpass=f=1800,volume=0.25,tremolo=f=3:d=0.7,afade=t=out:st=2:d=0.8"],
  ["laughter.wav", "anoisesrc=color=pink:duration=1.8", "highpass=f=500,lowpass=f=2400,volume=0.24,tremolo=f=5:d=0.8,afade=t=out:st=1.1:d=0.7"],
  ["fire.wav", "anoisesrc=color=white:duration=10", "highpass=f=700,lowpass=f=5200,volume=0.10,tremolo=f=4:d=0.25"],
  ["water-drip.wav", "aevalsrc=0.32*sin(2*PI*1250*t)*exp(-18*t):s=44100:d=0.45", "highpass=f=500,volume=0.6"],
  ["paper-rustle.wav", "anoisesrc=color=white:duration=1.1", "highpass=f=900,lowpass=f=7000,volume=0.42,tremolo=f=9:d=0.8"],
  ["cloth-rustle.wav", "anoisesrc=color=pink:duration=0.9", "highpass=f=300,lowpass=f=2600,volume=0.32,tremolo=f=14:d=0.75"],
  ["footsteps-gravel.wav", "anoisesrc=color=brown:duration=1.6", "highpass=f=120,lowpass=f=900,volume=0.65,tremolo=f=3:d=0.85"],
  ["footsteps-wood.wav", "anoisesrc=color=brown:duration=1.4", "highpass=f=180,lowpass=f=1400,volume=0.6,tremolo=f=3:d=0.8"],
  ["wind-whistle.wav", "sine=frequency=680:duration=4", "volume=0.12,vibrato=f=0.6:d=0.8,lowpass=f=1800"],
  ["crow-caw.wav", "aevalsrc=0.25*sin(2*PI*(420-120*t)*t)*exp(-1.7*t):s=44100:d=0.9", "highpass=f=250,lowpass=f=1800,volume=0.65"]

];

function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", args, { stdio: "ignore" });
    child.on("error", reject);
    child.on("close", code => code === 0 ? resolve() : reject(new Error("Gagal membuat SFX sintetis (ffmpeg exit " + code + ")")));
  });
}

export async function generateSoundAssets({ outputDir = DEFAULT_OUTPUT_DIR } = {}) {
  await fs.mkdir(outputDir, { recursive: true });
  for (const [name, source, filters] of assets) {
    const target = path.join(outputDir, name);
    const realAssetDir = String(process.env.SFX_ASSET_DIR || "").trim();
    if (realAssetDir) {
      const supplied = path.join(realAssetDir, name);
      try {
        const info = await stat(supplied);
        if (info.size > 2048) {
          await copyFile(supplied, target);
          console.log("[audio] Menggunakan SFX rekaman:", name);
          continue;
        }
      } catch {}
    }
    try { await fs.access(target); if (name !== "phone-ringtone.wav") continue; } catch {}
    await run(["-y", "-f", "lavfi", "-i", source, "-af", filters, "-ar", "44100", "-ac", "2", target]);
  }
  return assets.map(([name]) => name);
}
