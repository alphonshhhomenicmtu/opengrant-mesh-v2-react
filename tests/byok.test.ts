import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BYOK_PRESETS,
  DEFAULT_BYOK_CONFIG,
  clearByokConfig,
  loadByokConfig,
  saveByokConfig,
  synthesizeWithByok,
  validateEndpointUrl,
} from '../src/engine/byok';
import type { ByokConfig } from '../src/types/mesh';

const provider: ByokConfig = {
  preset: 'openai-compatible',
  baseUrl: ' https://models.example/v1/ ',
  model: 'test-model',
  apiKey: 'test-token',
};
const summary = 'Deterministic result.';
const sessionKey = 'opengrant_mesh_byok_v1';

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('BYOK settings', () => {
  it('loads the old OpenAI preset and wipes it from session storage', () => {
    const data = new Map([[sessionKey, JSON.stringify({ preset: 'openai', apiKey: 'test-token' })]]);
    const localStorage = { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() };
    vi.stubGlobal('window', {
      sessionStorage: {
        getItem: (key: string) => data.get(key) ?? null,
        setItem: (key: string, value: string) => data.set(key, value),
        removeItem: (key: string) => data.delete(key),
      },
      localStorage,
    });

    expect(loadByokConfig()).toEqual({
      preset: 'openai-compatible',
      baseUrl: BYOK_PRESETS['openai-compatible'].baseUrl,
      model: BYOK_PRESETS['openai-compatible'].defaultModel,
      apiKey: 'test-token',
    });
    saveByokConfig(provider);
    expect(loadByokConfig()).toEqual(provider);
    expect(clearByokConfig()).toEqual(DEFAULT_BYOK_CONFIG);
    expect(data.has(sessionKey)).toBe(false);
    expect(loadByokConfig()).toEqual(DEFAULT_BYOK_CONFIG);
    expect(localStorage.setItem).not.toHaveBeenCalled();
    expect(localStorage.getItem).not.toHaveBeenCalled();
    expect(localStorage.removeItem).not.toHaveBeenCalled();
  });

  it('uses defaults if reading storage fails', () => {
    vi.stubGlobal('window', {
      get sessionStorage() { throw new Error('Storage unavailable'); },
    });
    expect(loadByokConfig()).toEqual(DEFAULT_BYOK_CONFIG);
    expect(() => saveByokConfig(provider)).not.toThrow();
    expect(clearByokConfig()).toEqual(DEFAULT_BYOK_CONFIG);
  });

  it.each(['https://models.example/v1', 'http://localhost:11434/v1', 'http://127.0.0.1/v1'])(
    'allows supported base URL %s', (url) => expect(validateEndpointUrl(url).valid).toBe(true),
  );

  it.each([
    '', 'not-a-url', 'http://models.example', 'http://localhost.example',
    'https://user@models.example/v1', 'https://models.example/v1?a=1', 'https://models.example/v1#route',
  ])('rejects unsupported base URL %s', (url) => expect(validateEndpointUrl(url).valid).toBe(false));
});

describe('BYOK network and request limits', () => {
  it('uses the local result when configuration is missing or invalid', async () => {
    for (const config of [DEFAULT_BYOK_CONFIG, { ...provider, baseUrl: 'http://models.example' }]) {
      await expect(synthesizeWithByok(config, 'Audit grants', summary, {})).resolves.toEqual({
        text: summary, usedByok: false,
      });
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('uses one bounded completion request with cookies and redirects disabled', async () => {
    const request = vi.mocked(fetch).mockResolvedValue(Response.json({
      choices: [{ message: { content: ' Provider result. ' } }],
    }));
    await expect(synthesizeWithByok(provider, 'Audit grants', summary, {
      report: 'x'.repeat(4000),
    })).resolves.toEqual({ text: 'Provider result.', usedByok: true });

    expect(request).toHaveBeenCalledExactlyOnceWith(
      'https://models.example/v1/chat/completions',
      expect.objectContaining({
        method: 'POST', redirect: 'error', credentials: 'omit',
        headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
      }),
    );
    const body = JSON.parse(String(request.mock.lastCall?.[1]?.body));
    expect(body).toMatchObject({ model: 'test-model', max_tokens: 220 });
    const context = body.messages[1].content.split('Deterministic Output JSON:\n')[1];
    expect(context).toHaveLength(3500);
    expect(JSON.stringify(body)).not.toContain('test-token');
  });

  it.each([
    [() => new Response('', { status: 429 }), 'HTTP 429'],
    [() => Response.json({ choices: [{ message: { content: '' } }] }), 'empty completion'],
    [() => Response.json({ choices: [{ message: { content: [] } }] }), 'empty completion'],
    [() => new Response('invalid JSON'), 'could not complete'],
  ] as const)('falls back after an unusable response (%#)', async (makeResponse, notice) => {
    vi.mocked(fetch).mockResolvedValue(makeResponse());
    await expect(synthesizeWithByok(provider, 'Audit grants', summary, {})).resolves.toMatchObject({
      text: summary, usedByok: false, notice: expect.stringContaining(notice),
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('falls back on a network error without exposing the provider error text', async () => {
    vi.mocked(fetch).mockRejectedValue(new Error('Provider diagnostics contain test-token'));
    const result = await synthesizeWithByok(provider, 'Audit grants', summary, {});
    expect(result).toMatchObject({ text: summary, usedByok: false });
    expect(result.notice).not.toContain('test-token');
  });

  it('aborts at 12 seconds and leaves no retry or timer pending', async () => {
    vi.useFakeTimers();
    const request = vi.mocked(fetch).mockImplementation((_url, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
      }),
    );
    const result = synthesizeWithByok(provider, 'Audit grants', summary, {});
    await vi.advanceTimersByTimeAsync(11999);
    expect(request.mock.lastCall?.[1]?.signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(request.mock.lastCall?.[1]?.signal?.aborted).toBe(true);
    expect(await result).toMatchObject({
      text: summary, usedByok: false, notice: expect.stringContaining('12 seconds'),
    });
    expect(request).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
