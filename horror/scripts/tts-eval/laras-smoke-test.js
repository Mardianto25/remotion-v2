import fs from "node:fs/promises";
import path from "node:path";
import { generateLarasNarration } from "../../src/audio/larasTts.js";

const text = "Pernahkah kamu merasa hidup begitu berat? Ada masa ketika semua doa terasa belum dijawab. Namun jangan buru-buru menyerah, karena pertolongan Allah bisa datang dari arah yang tidak pernah kita sangka.";
const outputDir = path.resolve("horror/out/tts-eval/laras");
const audioPath = path.join(outputDir, "laras-sample.mp3");
const subtitlePath = path.join(outputDir, "laras-sample.vtt");

const result = await generateLarasNarration(text, audioPath, subtitlePath);
const stat = await fs.stat(audioPath);
console.log(JSON.stringify({ ...result, bytes: stat.size }, null, 2));
