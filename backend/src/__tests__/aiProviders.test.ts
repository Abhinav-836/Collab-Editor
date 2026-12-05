import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Fake axios: records which provider was called and answers per test.
const net = vi.hoisted(() => ({
  calls: [] as string[],
  gemini: async (): Promise<any> => ({ data: { candidates: [{ content: { parts: [{ text: 'from gemini' }] } }] } }),
  ollama: async (): Promise<any> => ({ data: { message: { content: 'from ollama' } } })
}));

vi.mock('axios', () => ({
  default: {
    post: (url: string) => {
      const provider = url.includes('generativelanguage') ? 'gemini' : 'ollama';
      net.calls.push(provider);
      return provider === 'gemini' ? net.gemini() : net.ollama();
    },
    get: async () => ({ data: { models: [{ name: 'gemma4:31b-cloud' }] } })
  }
}));

const fail = (status: number, message: string) => async () => {
  const err: any = new Error(message);
  err.response = { status, data: { error: { message } } };
  throw err;
};

async function load(withGemini: boolean) {
  vi.resetModules();
  if (withGemini) process.env.GEMINI_API_KEY = 'test-key';
  else delete process.env.GEMINI_API_KEY;
  return import('../services/ollamaService.js');
}

describe('AI providers', () => {
  beforeEach(() => {
    net.calls = [];
    net.gemini = async () => ({ data: { candidates: [{ content: { parts: [{ text: 'from gemini' }] } }] } });
    net.ollama = async () => ({ data: { message: { content: 'from ollama' } } });
  });
  afterEach(() => {
    delete process.env.GEMINI_API_KEY;
  });

  it('uses Gemini first when its key is set', async () => {
    const { ollamaService, DEFAULT_MODEL } = await load(true);
    expect(DEFAULT_MODEL).toMatch(/^gemini-/);
    expect(await ollamaService.generateCompletion('hi')).toBe('from gemini');
    expect(net.calls).toEqual(['gemini']);
  });

  it('retries a busy Gemini before giving up on it', async () => {
    let n = 0;
    net.gemini = async () => {
      n += 1;
      if (n === 1) return fail(503, 'This model is currently experiencing high demand')();
      return { data: { candidates: [{ content: { parts: [{ text: 'from gemini' }] } }] } };
    };
    const { ollamaService } = await load(true);
    expect(await ollamaService.generateCompletion('hi')).toBe('from gemini');
    expect(net.calls).toEqual(['gemini', 'gemini']);
  });

  it('does not retry Gemini when the key is wrong', async () => {
    net.gemini = fail(400, 'API key not valid');
    const { ollamaService } = await load(true);
    expect(await ollamaService.generateCompletion('hi')).toBe('from ollama');
    expect(net.calls).toEqual(['gemini', 'ollama']);
  });

  it('goes straight to the lighter Gemini model after a timeout', async () => {
    const models: string[] = [];
    net.gemini = async () => {
      models.push('x');
      if (models.length === 1) {
        const err: any = new Error('timeout of 40000ms exceeded');
        err.code = 'ECONNABORTED';
        throw err;
      }
      return { data: { candidates: [{ content: { parts: [{ text: 'from lite' }] } }] } };
    };
    const { ollamaService } = await load(true);
    expect(await ollamaService.generateCompletion('hi')).toBe('from lite');
    expect(net.calls).toEqual(['gemini', 'gemini']);
  });

  it('falls back to Ollama when every Gemini model is busy', async () => {
    net.gemini = fail(429, 'quota exceeded');
    const { ollamaService } = await load(true);
    expect(await ollamaService.generateCompletion('hi')).toBe('from ollama');
    expect(net.calls).toEqual(['gemini', 'gemini', 'gemini', 'ollama']);
  });

  it('falls back to Gemini when the Ollama model is picked and Ollama is out of credits', async () => {
    net.ollama = fail(402, 'Add usage credits or subscribe');
    const { ollamaService } = await load(true);
    expect(await ollamaService.generateCompletion('hi', 'gemma4:31b-cloud')).toBe('from gemini');
    expect(net.calls).toEqual(['ollama', 'gemini']);
  });

  it('fails clearly when both providers fail', async () => {
    net.gemini = fail(500, 'down');
    net.ollama = fail(402, 'Add usage credits');
    const { ollamaService } = await load(true);
    await expect(ollamaService.generateCompletion('hi')).rejects.toThrow();
  });

  it('uses only Ollama when there is no Gemini key', async () => {
    const { ollamaService, DEFAULT_MODEL } = await load(false);
    expect(DEFAULT_MODEL).toBe('gemma4:31b-cloud');
    expect(await ollamaService.generateCompletion('hi', 'gemini-2.5-flash')).toBe('from ollama');
    expect(net.calls).toEqual(['ollama']);
  });

  it('lists Gemini first in the model picker', async () => {
    const { ollamaService } = await load(true);
    const names = (await ollamaService.getAvailableModels()).map((m) => m.name);
    expect(names[0]).toMatch(/^gemini-/);
    expect(names).toContain('gemma4:31b-cloud');
  });
});
