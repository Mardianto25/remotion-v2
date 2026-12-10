import { GoogleGenAI } from '@google/genai';

function isRetryableGeminiError(error) {
  const status = Number(error?.status || error?.code);
  const message = String(error?.message || error || '');
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504 ||
    /429|resource.?exhausted|quota|rate.?limit|overloaded|temporarily unavailable|service unavailable/i.test(message);
}

async function generateCloudflare(prompt, task) {
  const accountId = process.env.CF_ACCOUNT_ID;
  const apiToken = process.env.CF_API_TOKEN;
  if (!accountId || !apiToken) {
    throw new Error('Cloudflare Workers AI fallback belum dikonfigurasi. Isi CF_ACCOUNT_ID dan CF_API_TOKEN.');
  }

  const model = process.env.CF_TEXT_MODEL || '@cf/google/gemma-4-26b-a4b-it';
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1/chat/completions`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: 'Ikuti instruksi pengguna secara tepat. Jika diminta JSON, keluarkan JSON valid saja tanpa markdown.' },
        { role: 'user', content: prompt }
      ],
      temperature: 0.4
    }),
    signal: AbortSignal.timeout(Number(process.env.CF_TEXT_TIMEOUT_MS || 90000))
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.success === false) {
    const detail = payload.errors?.map(item => item.message).filter(Boolean).join('; ') || JSON.stringify(payload).slice(0, 500);
    throw new Error(`Cloudflare Workers AI ${response.status}: ${detail}`);
  }

  const content = payload.choices?.[0]?.message?.content;
  const text = typeof content === 'string'
    ? content
    : Array.isArray(content) ? content.map(part => part.text || '').join('') : '';
  if (!text.trim()) throw new Error('Cloudflare Workers AI mengembalikan respons kosong.');

  console.warn(`[AI Fallback] ${task}: Cloudflare Workers AI (${model}) digunakan.`);
  return { text: text.trim(), provider: 'cloudflare-workers-ai', model };
}

export async function generateTextWithFallback({ prompt, geminiModel, task = 'text-generation' }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const model = geminiModel || process.env.GEMINI_MODEL || 'gemini-2.5-flash';
      const response = await ai.models.generateContent({ model, contents: prompt });
      const text = String(response.text || '').trim();
      if (!text) throw new Error('Gemini mengembalikan respons kosong.');
      return { text, provider: 'gemini', model };
    } catch (error) {
      if (!isRetryableGeminiError(error)) throw error;
      console.warn(`[AI Fallback] Gemini ${task} gagal karena limit/gangguan (${error.message}). Beralih ke Cloudflare Workers AI.`);
    }
  } else {
    console.warn(`[AI Fallback] GEMINI_API_KEY tidak tersedia untuk ${task}; mencoba Cloudflare Workers AI.`);
  }

  return generateCloudflare(prompt, task);
}
