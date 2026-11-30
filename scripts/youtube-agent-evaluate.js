import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

const ROOT = process.cwd();
const INPUT_PATH = path.join(ROOT, 'out', 'youtube-agent', 'performance.json');
const OUTPUT_PATH = path.join(ROOT, 'out', 'youtube-agent', 'evaluation.md');
const MODEL = process.env.YOUTUBE_AGENT_GEMINI_MODEL || process.env.GEMINI_MODEL || 'gemini-2.5-flash';

function parseJson(text) {
  return JSON.parse(String(text || '').trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, ''));
}

async function main() {
  if (!fs.existsSync(INPUT_PATH)) {
    throw new Error(`File ${INPUT_PATH} belum ada. Isi performance.json dengan data YouTube Studio terlebih dahulu.`);
  }
  if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY belum dikonfigurasi.');

  const performance = JSON.parse(fs.readFileSync(INPUT_PATH, 'utf8'));
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const prompt = `
You are auditing a YouTube Shorts video using ONLY the supplied analytics.
Do not invent missing metrics or claim causal certainty. Clearly label unavailable data.
Evaluate packaging, audience response, retention, and practical next steps.
If retention data is absent, explicitly say that a YouTube Studio audience-retention export is needed.
Return ONLY valid JSON:
{
  "summary": "...",
  "strengths": ["..."],
  "issues": ["..."],
  "retentionFindings": ["..."],
  "packagingFindings": ["..."],
  "nextActions": ["..."],
  "missingData": ["..."]
}
ANALYTICS JSON:
${JSON.stringify(performance).slice(0, 20000)}
`;
  const response = await ai.models.generateContent({ model: MODEL, contents: prompt });
  const report = parseJson(response.text);
  const markdown = `# YouTube Shorts Evaluation

Generated: ${new Date().toISOString()}

## Summary
${report.summary || 'No summary provided.'}

## Strengths
${(report.strengths || []).map(x => `- ${x}`).join('\n')}

## Issues
${(report.issues || []).map(x => `- ${x}`).join('\n')}

## Retention findings
${(report.retentionFindings || []).map(x => `- ${x}`).join('\n')}

## Packaging findings
${(report.packagingFindings || []).map(x => `- ${x}`).join('\n')}

## Recommended next actions
${(report.nextActions || []).map((x, i) => `${i + 1}. ${x}`).join('\n')}

## Missing data
${(report.missingData || []).map(x => `- ${x}`).join('\n')}

---
This report is advisory. Verify recommendations against YouTube Studio and the original video.
`;
  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, markdown);
  console.log('[YouTube Agent] Evaluation saved:', OUTPUT_PATH);
}

main().catch(error => {
  console.error('[YouTube Agent Evaluation Error]', error);
  process.exit(1);
});
