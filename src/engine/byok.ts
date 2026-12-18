import { FRONT_MAN_INSTRUCTIONS } from '../data/manifests';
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

export interface AgentToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export interface AgentToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export const OPENGRANT_OPENAI_TOOLS: AgentToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'website_audit_eligibility',
      description: 'Audit curated developer grant programs for an applicant country, team type, and KYC threshold.',
      parameters: {
        type: 'object',
        properties: {
          country: { type: 'string', description: 'ISO country code such as EU, US, CN, SG, IN, BR, GB, or GLOBAL.' },
          team_type: { type: 'string', enum: ['solo', 'startup', 'student', 'enterprise'] },
          max_kyc_threshold_usd: { type: 'number', description: 'Optional maximum KYC threshold in USD.' },
        },
        required: ['country', 'team_type'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'website_compare_programs',
      description: 'Compare two curated developer grant programs side by side.',
      parameters: {
        type: 'object',
        properties: {
          program_a: { type: 'string', description: 'First grant program name or ID.' },
          program_b: { type: 'string', description: 'Second grant program name or ID.' },
        },
        required: ['program_a', 'program_b'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'website_simulate_rubric',
      description: 'Simulate weighted judging rubric scores for a specific grant program.',
      parameters: {
        type: 'object',
        properties: {
          grant_name: { type: 'string', description: 'Grant program name or ID.' },
        },
        required: ['grant_name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'website_export_grant_shortlist',
      description: 'Irreversible action: finalize and export a binding grant shortlist. Requires explicit user confirmation before running.',
      parameters: {
        type: 'object',
        properties: {
          grant_ids: {
            type: 'array',
            items: { type: 'string' },
            description: 'Grant IDs to include in the exported shortlist.',
          },
          recipient_label: { type: 'string', description: 'Team or applicant label for the shortlist.' },
        },
        required: ['grant_ids'],
      },
    },
  },
];

export async function runAgentLoopWithByok(
  config: ByokConfig,
  query: string,
  executeTool: (name: string, rawArgs: string) => Promise<unknown>
): Promise<{ text: string; usedByok: boolean; toolCount: number; notice?: string }> {
  if (!isByokActive(config)) {
    return { text: '', usedByok: false, toolCount: 0 };
  }

  const endpoint = `${config.baseUrl.trim().replace(/\/+$/, '')}/chat/completions`;
  const messages: Array<Record<string, unknown>> = [
    { role: 'system', content: FRONT_MAN_INSTRUCTIONS },
    { role: 'user', content: query },
  ];

  let toolCount = 0;

  for (let step = 0; step < 6; step += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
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
          max_tokens: 256,
          messages,
          tools: OPENGRANT_OPENAI_TOOLS,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        return {
          text: '',
          usedByok: false,
          toolCount,
          notice: `BYOK endpoint returned HTTP ${response.status}; fell back to Deterministic Local Runtime.`,
        };
      }

      const payload = (await response.json()) as {
        choices?: Array<{
          message?: {
            content?: unknown;
            tool_calls?: AgentToolCall[];
          };
        }>;
      } | null;

      const message = payload?.choices?.[0]?.message;
      if (!message) {
        return {
          text: '',
          usedByok: false,
          toolCount,
          notice: 'BYOK endpoint returned an empty completion; fell back to Deterministic Local Runtime.',
        };
      }

      const toolCalls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
      if (toolCalls.length > 0) {
        messages.push({
          role: 'assistant',
          content: typeof message.content === 'string' ? message.content : null,
          tool_calls: toolCalls,
        });

        for (const tc of toolCalls) {
          toolCount += 1;
          const toolResult = await executeTool(tc.function?.name ?? '', tc.function?.arguments ?? '{}');
          messages.push({
            role: 'tool',
            tool_call_id: tc.id,
            content: JSON.stringify(toolResult),
          });
        }
        continue;
      }

      const content = typeof message.content === 'string' ? message.content.trim() : '';
      if (!content) {
        return {
          text: '',
          usedByok: false,
          toolCount,
          notice: 'BYOK endpoint returned an empty completion; fell back to Deterministic Local Runtime.',
        };
      }

      return { text: content, usedByok: true, toolCount };
    } catch {
      return {
        text: '',
        usedByok: false,
        toolCount,
        notice: controller.signal.aborted
          ? 'BYOK timed out after 15 seconds. The local result is shown below.'
          : 'BYOK could not complete the request. The local result is shown below.',
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  return {
    text: '',
    usedByok: false,
    toolCount,
    notice: 'BYOK exceeded maximum tool steps; fell back to Deterministic Local Runtime.',
  };
}
