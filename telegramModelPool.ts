export type PoolDomain =
  | 'general'
  | 'bible_theology'
  | 'history'
  | 'math'
  | 'law'
  | 'marketing_sales'
  | 'coding'
  | 'piligrim_vpn';

export type ProviderId = 'groq' | 'openrouter' | 'cerebras' | 'huggingface' | 'custom';

export interface PoolMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface PoolCandidate {
  provider: ProviderId;
  model: string;
}

export interface PoolResult {
  text: string;
  provider: ProviderId;
  model: string;
  latencyMs: number;
}

interface ProviderConfig {
  id: ProviderId;
  baseUrl: string;
  apiKey: string;
  extraHeaders?: Record<string, string>;
}

const DEFAULT_TIMEOUT_MS = 12_000;
const RATE_LIMIT_COOLDOWN_MS = 60_000;
const ERROR_COOLDOWN_MS = 20_000;

const cooldownMap = new Map<string, number>();

function isBlockedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().trim();
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (h === '127.0.0.1' || h === '0.0.0.0' || h === '::1' || h === '[::1]') return true;
  if (/^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) return true;
  const m172 = h.match(/^172\.(\d{1,3})\./);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export function validateExternalHttpsUrl(raw: string): string | null {
  const cleaned = raw.trim().replace(/\/+$/, '');
  if (!cleaned) return null;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:') return null;
    if (isBlockedHostname(parsed.hostname)) return null;
    return cleaned;
  } catch {
    return null;
  }
}

function getConfiguredProviders(): Map<ProviderId, ProviderConfig> {
  const map = new Map<ProviderId, ProviderConfig>();

  const groqKey = process.env.GROQ_API_KEY?.trim() ?? '';
  if (groqKey) {
    map.set('groq', {
      id: 'groq',
      baseUrl: 'https://api.groq.com/openai/v1',
      apiKey: groqKey,
    });
  }

  const openrouterKey = process.env.OPENROUTER_API_KEY?.trim() ?? '';
  if (openrouterKey) {
    map.set('openrouter', {
      id: 'openrouter',
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKey: openrouterKey,
      extraHeaders: {
        'X-Title': 'Piligrim Voice Assistant',
      },
    });
  }

  const cerebrasKey = process.env.CEREBRAS_API_KEY?.trim() ?? '';
  if (cerebrasKey) {
    map.set('cerebras', {
      id: 'cerebras',
      baseUrl: 'https://api.cerebras.ai/v1',
      apiKey: cerebrasKey,
    });
  }

  const hfKey = process.env.HF_API_TOKEN?.trim() ?? '';
  if (hfKey) {
    map.set('huggingface', {
      id: 'huggingface',
      baseUrl: 'https://router.huggingface.co/v1',
      apiKey: hfKey,
    });
  }

  const customUrl = validateExternalHttpsUrl(process.env.CUSTOM_LLM_BASE_URL ?? '');
  const customKey = process.env.CUSTOM_LLM_API_KEY?.trim() ?? '';
  if (customUrl && customKey) {
    map.set('custom', {
      id: 'custom',
      baseUrl: customUrl,
      apiKey: customKey,
    });
  }

  return map;
}

export function getDomainCandidateChain(domain: PoolDomain): PoolCandidate[] {
  const customModel = process.env.CUSTOM_LLM_MODEL?.trim() ?? '';
  const customEntry: PoolCandidate[] = customModel
    ? [{ provider: 'custom', model: customModel }]
    : [];

  const chains: Record<PoolDomain, PoolCandidate[]> = {
    coding: [
      ...customEntry,
      { provider: 'openrouter', model: 'qwen/qwen3-coder:free' },
      { provider: 'groq', model: 'qwen/qwen3-32b' },
      { provider: 'cerebras', model: 'qwen-3-32b' },
      { provider: 'openrouter', model: 'deepseek/deepseek-r1:free' },
      { provider: 'huggingface', model: 'Qwen/Qwen2.5-Coder-32B-Instruct' },
      { provider: 'groq', model: 'llama-3.3-70b-versatile' },
      { provider: 'openrouter', model: 'meta-llama/llama-3.3-70b-instruct:free' },
    ],
    math: [
      ...customEntry,
      { provider: 'openrouter', model: 'deepseek/deepseek-r1:free' },
      { provider: 'groq', model: 'qwen/qwen3-32b' },
      { provider: 'cerebras', model: 'qwen-3-32b' },
      { provider: 'huggingface', model: 'deepseek-ai/DeepSeek-R1' },
      { provider: 'groq', model: 'llama-3.3-70b-versatile' },
      { provider: 'openrouter', model: 'meta-llama/llama-3.3-70b-instruct:free' },
    ],
    history: [
      ...customEntry,
      { provider: 'groq', model: 'llama-3.3-70b-versatile' },
      { provider: 'cerebras', model: 'llama-3.3-70b' },
      { provider: 'openrouter', model: 'meta-llama/llama-3.3-70b-instruct:free' },
      { provider: 'openrouter', model: 'google/gemma-3-27b-it:free' },
      { provider: 'huggingface', model: 'meta-llama/Llama-3.3-70B-Instruct' },
      { provider: 'openrouter', model: 'deepseek/deepseek-r1:free' },
    ],
    bible_theology: [
      ...customEntry,
      { provider: 'groq', model: 'llama-3.3-70b-versatile' },
      { provider: 'cerebras', model: 'llama-3.3-70b' },
      { provider: 'openrouter', model: 'google/gemma-3-27b-it:free' },
      { provider: 'openrouter', model: 'meta-llama/llama-3.3-70b-instruct:free' },
      { provider: 'huggingface', model: 'meta-llama/Llama-3.3-70B-Instruct' },
    ],
    law: [
      ...customEntry,
      { provider: 'openrouter', model: 'deepseek/deepseek-r1:free' },
      { provider: 'groq', model: 'llama-3.3-70b-versatile' },
      { provider: 'cerebras', model: 'llama-3.3-70b' },
      { provider: 'openrouter', model: 'meta-llama/llama-3.3-70b-instruct:free' },
      { provider: 'huggingface', model: 'Qwen/Qwen2.5-72B-Instruct' },
    ],
    marketing_sales: [
      ...customEntry,
      { provider: 'groq', model: 'llama-3.3-70b-versatile' },
      { provider: 'cerebras', model: 'llama-3.3-70b' },
      { provider: 'openrouter', model: 'google/gemma-3-27b-it:free' },
      { provider: 'openrouter', model: 'meta-llama/llama-3.3-70b-instruct:free' },
      { provider: 'huggingface', model: 'meta-llama/Llama-3.3-70B-Instruct' },
    ],
    piligrim_vpn: [
      ...customEntry,
      { provider: 'groq', model: 'llama-3.1-8b-instant' },
      { provider: 'groq', model: 'llama-3.3-70b-versatile' },
      { provider: 'cerebras', model: 'llama-3.3-70b' },
      { provider: 'openrouter', model: 'meta-llama/llama-3.3-70b-instruct:free' },
    ],
    general: [
      ...customEntry,
      { provider: 'groq', model: 'llama-3.3-70b-versatile' },
      { provider: 'cerebras', model: 'llama-3.3-70b' },
      { provider: 'openrouter', model: 'google/gemma-3-27b-it:free' },
      { provider: 'openrouter', model: 'meta-llama/llama-3.3-70b-instruct:free' },
      { provider: 'groq', model: 'llama-3.1-8b-instant' },
      { provider: 'huggingface', model: 'meta-llama/Llama-3.3-70B-Instruct' },
    ],
  };

  return chains[domain] ?? chains.general;
}

export function getModelPoolFlags(): Record<string, boolean> {
  const providers = getConfiguredProviders();
  return {
    groq: providers.has('groq'),
    openrouter: providers.has('openrouter'),
    cerebras: providers.has('cerebras'),
    huggingface: providers.has('huggingface'),
    custom: providers.has('custom'),
    gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
  };
}

function stripReasoningTags(raw: string): string {
  // Some reasoning models (e.g. DeepSeek R1 / Qwen3) emit <think>...</think> blocks that must never be spoken aloud.
  return raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

export async function runModelPoolChain(
  domain: PoolDomain,
  messages: PoolMessage[],
  options?: { timeoutMs?: number }
): Promise<PoolResult | null> {
  const providers = getConfiguredProviders();
  if (providers.size === 0) return null;

  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const now = Date.now();
  const candidates = getDomainCandidateChain(domain).filter((c) => providers.has(c.provider));
  if (candidates.length === 0) return null;

  for (const candidate of candidates) {
    const cooldownKey = `${candidate.provider}:${candidate.model}`;
    const blockedUntil = cooldownMap.get(cooldownKey) ?? 0;
    if (blockedUntil > now) continue;

    const cfg = providers.get(candidate.provider);
    if (!cfg) continue;

    const startedAt = Date.now();
    try {
      const resp = await fetch(`${cfg.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.apiKey}`,
          ...(cfg.extraHeaders ?? {}),
        },
        body: JSON.stringify({
          model: candidate.model,
          messages,
          temperature: domain === 'math' || domain === 'coding' || domain === 'law' ? 0.25 : 0.65,
          max_tokens: domain === 'coding' ? 1400 : 750,
          stream: false,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (resp.status === 429) {
        cooldownMap.set(cooldownKey, Date.now() + RATE_LIMIT_COOLDOWN_MS);
        console.warn(`[ModelPool] 429 rate-limit provider=${candidate.provider} model=${candidate.model}, switching`);
        continue;
      }
      if (!resp.ok) {
        cooldownMap.set(cooldownKey, Date.now() + ERROR_COOLDOWN_MS);
        console.warn(`[ModelPool] HTTP ${resp.status} provider=${candidate.provider} model=${candidate.model}, switching`);
        continue;
      }

      const data = (await resp.json().catch(() => null)) as {
        choices?: Array<{ message?: { content?: unknown } }>;
      } | null;
      const rawContent = data?.choices?.[0]?.message?.content;
      const text = typeof rawContent === 'string' ? stripReasoningTags(rawContent) : '';
      if (!text) {
        cooldownMap.set(cooldownKey, Date.now() + ERROR_COOLDOWN_MS);
        continue;
      }

      cooldownMap.delete(cooldownKey);
      const latencyMs = Date.now() - startedAt;
      console.log(
        `[ModelPool] ok domain=${domain} provider=${candidate.provider} model=${candidate.model} ms=${latencyMs}`
      );
      return { text, provider: candidate.provider, model: candidate.model, latencyMs };
    } catch (err) {
      cooldownMap.set(cooldownKey, Date.now() + ERROR_COOLDOWN_MS);
      const errName = err instanceof Error ? err.name : 'Error';
      console.warn(
        `[ModelPool] failed provider=${candidate.provider} model=${candidate.model} err=${errName}, switching`
      );
    }
  }

  return null;
}

export function resetModelPoolCooldowns(): void {
  cooldownMap.clear();
}
