import { readFileSync } from "node:fs";

const VIDEO_SKILL_URL = new URL("../../../.agents/skills/video-production/SKILL.md", import.meta.url);

function loadRuntimeRules() {
  const skill = readFileSync(VIDEO_SKILL_URL, "utf8");
  const section = skill.match(/## Runtime direction rules\s+([\s\S]*?)(?:\n## |$)/);
  if (!section?.[1]) throw new Error("Runtime direction rules tidak ditemukan pada Video Production Skill.");
  return section[1].replace(/\s+/g, " ").trim();
}

export const VIDEO_RUNTIME_RULES = loadRuntimeRules();

export function createSceneDirection(scene = {}, index = 0) {
  const text = [scene.heading, scene.narration, scene.mood].join(" ").toLowerCase();
  const close = /mata|wajah|air mata|tangan|ponsel|pesan|surat|foto|detail|menangis|berbisik/.test(text);
  const reveal = /ternyata|terungkap|menemukan|menyadari|rahasia|bukti|jawaban|akhirnya/.test(text);
  const reflective = /merenung|hening|diam|doa|berdoa|sujud|renungan|ikhlas|bersyukur/.test(text);
  const establishing = /rumah|jalanan|kota|desa|masjid|kantor|sekolah|langit|hutan|pantai|ruangan/.test(text) && !close;

  let movement = "drift";
  let intensity = 0.025;
  if (reflective) {
    movement = "static";
    intensity = 0.008;
  } else if (reveal || close) {
    movement = "push-in";
    intensity = reveal ? 0.055 : 0.045;
  } else if (establishing) {
    movement = index % 2 === 0 ? "pull-out" : "pan";
    intensity = 0.035;
  } else {
    movement = index % 2 === 0 ? "pan" : "push-in";
    intensity = 0.03;
  }

  return {
    movement,
    direction: index % 2 === 0 ? 1 : -1,
    intensity,
    guidance: VIDEO_RUNTIME_RULES
  };
}
