import axios from 'axios';

/**
 * Google Gemini (free tier from Google AI Studio). It is the assistant's main
 * model when GEMINI_API_KEY is set; Ollama Cloud is the backup.
 *
 * The key goes in the x-goog-api-key header, never the URL, so it can't end
 * up in request logs.
 */
const GEMINI_BASE = (process.env.GEMINI_URL || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');

export const GEMINI_MODEL = (process.env.GEMINI_MODEL || 'gemini-2.5-flash').replace(/^models\//, '');

export const geminiEnabled = () => Boolean(process.env.GEMINI_API_KEY);

export const isGeminiModel = (model: string) => model.startsWith('gemini-');

/** Model actually used: set once a 404 makes us look up a model that exists. */
let resolvedModel: string | null = null;

const keyHeader = () => ({ 'x-goog-api-key': process.env.GEMINI_API_KEY || '', 'Content-Type': 'application/json' });

/**
 * If the configured model name stops existing (Google retires model names),
 * pick the newest "flash" model that can generate text, so the assistant keeps
 * working without a redeploy.
 */
async function discoverModel(): Promise<string | null> {
  try {
    const res = await axios.get(`${GEMINI_BASE}/models`, { headers: keyHeader(), timeout: 15_000 });
    const names: string[] = (res.data?.models || [])
      .filter((m: any) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m: any) => String(m.name || '').replace(/^models\//, ''))
      .filter((n: string) => /^gemini-[\d.]+-flash$/.test(n));
    names.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    return names[0] ?? null;
  } catch {
    return null;
  }
}

async function generate(model: string, prompt: string, temperature: number): Promise<string> {
  const res = await axios.post(
    `${GEMINI_BASE}/models/${encodeURIComponent(model)}:generateContent`,
    {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature, maxOutputTokens: 2048 }
    },
    { headers: keyHeader(), timeout: 90_000 }
  );
  const parts = res.data?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts) ? parts.map((p: any) => p?.text || '').join('') : '';
  if (!text.trim()) {
    const reason = res.data?.candidates?.[0]?.finishReason || res.data?.promptFeedback?.blockReason || 'empty reply';
    throw new Error(`Gemini returned no text (${reason})`);
  }
  return text;
}

export async function geminiComplete(prompt: string, temperature = 0.7): Promise<string> {
  if (!geminiEnabled()) throw new Error('GEMINI_API_KEY is not set');
  const model = resolvedModel ?? GEMINI_MODEL;
  try {
    return await generate(model, prompt, temperature);
  } catch (error: any) {
    if (error.response?.status === 404 && !resolvedModel) {
      const found = await discoverModel();
      if (found && found !== model) {
        console.warn(`Gemini model ${model} not found, using ${found}`);
        resolvedModel = found;
        return generate(found, prompt, temperature);
      }
    }
    const detail = error.response?.data?.error?.message || error.message;
    throw new Error(`Gemini: ${String(detail).slice(0, 200)}`);
  }
}
