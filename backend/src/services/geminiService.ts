import axios from 'axios';

/**
 * Google Gemini (free tier from Google AI Studio). It is the assistant's main
 * model when GEMINI_API_KEY is set; Ollama Cloud is the backup.
 *
 * The key goes in the x-goog-api-key header, never the URL, so it can't end
 * up in request logs.
 */
const GEMINI_BASE = (process.env.GEMINI_URL || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');

export const GEMINI_MODEL = (process.env.GEMINI_MODEL || 'gemini-3.5-flash').replace(/^models\//, '');

/**
 * Tried when the main model is overloaded (503), rate-limited (429) or too
 * slow: Flash-Lite is Google's stable, fast model with its own free-tier limits.
 */
export const GEMINI_BACKUP_MODEL = (process.env.GEMINI_BACKUP_MODEL || 'gemini-3.1-flash-lite').replace(/^models\//, '');

const RETRY_DELAY_MS = 1_200;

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

function thinkingFor(model: string): Record<string, unknown> {
  if (/^gemini-[3-9]/.test(model)) return { thinkingConfig: { thinkingLevel: 'low' } };
  if (/^gemini-2\.5-flash/.test(model)) return { thinkingConfig: { thinkingBudget: 0 } };
  return {};
}

async function generate(model: string, prompt: string, temperature: number): Promise<string> {
  const res = await axios.post(
    `${GEMINI_BASE}/models/${encodeURIComponent(model)}:generateContent`,
    {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature,
        maxOutputTokens: 2048,
        // Thinking before answering made replies take 10-90 seconds; quick
        // coding help doesn't need it. Gemini 3 takes a level, 2.5 a token budget.
        ...thinkingFor(model)
      }
    },
    { headers: keyHeader(), timeout: 40_000 }
  );
  const parts = res.data?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts) ? parts.map((p: any) => p?.text || '').join('') : '';
  if (!text.trim()) {
    const reason = res.data?.candidates?.[0]?.finishReason || res.data?.promptFeedback?.blockReason || 'empty reply';
    throw new Error(`Gemini returned no text (${reason})`);
  }
  return text;
}

// Busy, rate-limited or too slow: worth trying again or trying the lighter model.
const isTimeout = (error: any) => error?.code === 'ECONNABORTED' || /timeout/i.test(error?.message || '');
const isBusy = (error: any) => [429, 500, 503].includes(error?.response?.status) || isTimeout(error);

export async function geminiComplete(prompt: string, temperature = 0.7): Promise<string> {
  if (!geminiEnabled()) throw new Error('GEMINI_API_KEY is not set');
  const main = resolvedModel ?? GEMINI_MODEL;
  const attempts: Array<{ model: string; wait: number }> = [
    { model: main, wait: 0 },
    { model: main, wait: RETRY_DELAY_MS },
    ...(GEMINI_BACKUP_MODEL && GEMINI_BACKUP_MODEL !== main ? [{ model: GEMINI_BACKUP_MODEL, wait: 0 }] : [])
  ];
  let lastError: any;
  for (const { model, wait } of attempts) {
    // A model that just timed out won't be faster a second later: go to the next one.
    if (wait && isTimeout(lastError)) continue;
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try {
      return await generate(model, prompt, temperature);
    } catch (error: any) {
      lastError = error;
      if (error.response?.status === 404 && model === main && !resolvedModel) {
        const found = await discoverModel();
        if (found && found !== model) {
          console.warn(`Gemini model ${model} not found, using ${found}`);
          resolvedModel = found;
          try {
            return await generate(found, prompt, temperature);
          } catch (again) {
            lastError = again;
          }
        }
      }
      // Only a busy or rate-limited Gemini is worth another try; a bad key isn't.
      if (!isBusy(lastError)) break;
    }
  }
  const detail = lastError?.response?.data?.error?.message || lastError?.message;
  throw new Error(`Gemini: ${String(detail).slice(0, 200)}`);
}
