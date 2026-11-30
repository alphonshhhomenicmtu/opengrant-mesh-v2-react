import type { ByokConfig } from '../types/mesh';

const SESSION_KEY = 'opengrant_mesh_byok_v1';

export const BYOK_PRESETS: Record<
  ByokConfig['preset'],
  { label: string; baseUrl: string; defaultModel: string }
> = {
  'mozilla-otari': {
    label: 'Mozilla Otari',
    baseUrl: 'https://api.otari.ai/api/v1',
    defaultModel: 'otari-default',
  },
  'openai-compatible': {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
  },
  custom: {
    label: 'Custom OpenAI-Compatible',
    baseUrl: '',
    defaultModel: 'llama-3.3-70b-instruct',
  },
};

export const DEFAULT_BYOK_CONFIG: ByokConfig = {
  preset: 'mozilla-otari',
  baseUrl: BYOK_PRESETS['mozilla-otari'].baseUrl,
  model: BYOK_PRESETS['mozilla-otari'].defaultModel,
  apiKey: '',
};

export function loadByokConfig(): ByokConfig {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return DEFAULT_BYOK_CONFIG;
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed) return DEFAULT_BYOK_CONFIG;
    const storedPreset = parsed.preset === 'openai' ? 'openai-compatible' : parsed.preset;
    const preset = storedPreset === 'openai-compatible' || storedPreset === 'custom'
      ? storedPreset
      : DEFAULT_BYOK_CONFIG.preset;
    return {
      preset,
      baseUrl: typeof parsed.baseUrl === 'string' ? parsed.baseUrl : BYOK_PRESETS[preset].baseUrl,
      model: typeof parsed.model === 'string' ? parsed.model : BYOK_PRESETS[preset].defaultModel,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
    };
  } catch {
    return DEFAULT_BYOK_CONFIG;
  }
}

export function saveByokConfig(config: ByokConfig): void {
  try {
    window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota / privacy mode errors gracefully
  }
}

export function clearByokConfig(): ByokConfig {
  try {
    window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore
  }
  return { ...DEFAULT_BYOK_CONFIG };
}

export function validateEndpointUrl(rawUrl: string): { valid: boolean; reason?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { valid: false, reason: 'Endpoint URL is required when using BYOK.' };
  try {
    const url = new URL(trimmed);
    if (url.username || url.password || url.search || url.hash) {
      return { valid: false, reason: 'Use a base URL without credentials, a query string, or a fragment.' };
    }
    const isLocal = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocal)) {
      return {
        valid: false,
        reason: 'Endpoint must use HTTPS (or http://localhost for local inference).',
      };
    }
    return { valid: true };
  } catch {
    return { valid: false, reason: 'Enter a valid URL such as https://api.otari.ai/api/v1' };
  }
}

export function isByokActive(config: ByokConfig): boolean {
  return Boolean(config.apiKey.trim() && validateEndpointUrl(config.baseUrl).valid);
}

export function getEndpointHostLabel(baseUrl: string): string {
  try {
    return new URL(baseUrl).host;
  } catch {
    return 'custom-endpoint';
  }
}

export async function synthesizeWithByok(
  config: ByokConfig,
  query: string,
  deterministicSummary: string,
  structuredContext: unknown
): Promise<{ text: string; usedByok: boolean; notice?: string }> {
  if (!isByokActive(config)) {
    return { text: deterministicSummary, usedByok: false };
  }

  const endpoint = `${config.baseUrl.trim().replace(/\/+$/, '')}/chat/completions`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      redirect: 'error',
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: config.model.trim() || 'otari-default',
        temperature: 0.2,
        max_tokens: 220,
        messages: [
          {
            role: 'system',
            content:
              'You are front_man inside OpenGrant Mesh (OAW Profile 0.3). Summarize the deterministic tool output in 2 concise, factual sentences for a developer evaluating grant eligibility or judging rubrics. Never fabricate programs or numbers outside the supplied JSON.',
          },
          {
            role: 'user',
            content: `Query: ${query}\nDeterministic Output JSON:\n${JSON.stringify(structuredContext).slice(0, 3500)}`,
          },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        text: deterministicSummary,
        usedByok: false,
        notice: `BYOK endpoint returned HTTP ${response.status}; fell back to Deterministic Local Runtime.`,
      };
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    } | null;
    const rawContent = payload?.choices?.[0]?.message?.content;
    const content = typeof rawContent === 'string' ? rawContent.trim() : '';

    if (!content) {
      return {
        text: deterministicSummary,
        usedByok: false,
        notice: 'BYOK endpoint returned an empty completion; fell back to Deterministic Local Runtime.',
      };
    }

    return { text: content, usedByok: true };
  } catch {
    return {
      text: deterministicSummary,
      usedByok: false,
      notice: controller.signal.aborted
        ? 'BYOK timed out after 12 seconds. The local result is shown below.'
        : 'BYOK could not complete the request. The local result is shown below.'
    };
  } finally {
    clearTimeout(timeout);
  }
}
