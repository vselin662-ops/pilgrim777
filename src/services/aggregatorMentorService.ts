import type {
  AggregatorCategory,
  AggregatorWorkflowMode,
} from '../data/aggregatorModels';
import type { FilmAspectRatio } from '../types/filmStudio';
import type { AppLanguage } from '../types/piligrim';
import { MESSENGER_RELAY_BASE_URL } from './piligrimMessengerBridge';

export type MentorNextActionKind =
  | 'apply_prompt'
  | 'switch_model'
  | 'upload_frame'
  | 'set_ratio'
  | 'generate'
  | 'none';

export interface MentorAdvice {
  stageNumber: number;
  stageTitle: string;
  guidance: string;
  whyItHelps: string;
  improvedPrompt: string;
  recommendedModelId: string;
  recommendedModelReason: string;
  nextActionLabel: string;
  nextActionKind: MentorNextActionKind;
  suggestedRatio?: FilmAspectRatio;
  checklist: string[];
  quickReplies: string[];
}

export interface MentorStudioState {
  category: AggregatorCategory;
  mode: AggregatorWorkflowMode;
  modelId: string;
  modelName: string;
  prompt: string;
  aspectRatio: FilmAspectRatio;
  durationSec: number;
  cameraMove: string;
  hasStartFrame: boolean;
  hasEndFrame: boolean;
  hasResult: boolean;
  historyCount: number;
  gpuConnected: boolean;
}

function resolveMentorEndpoint(): string {
  if (typeof window !== 'undefined' && window.location.hostname === 'appassets.androidplatform.net') {
    return `${MESSENGER_RELAY_BASE_URL}/studio/mentor`;
  }
  return '/api/studio/mentor';
}

export async function requestMentorAdvice(params: {
  lang: AppLanguage;
  message?: string;
  history: Array<{ role: 'user' | 'mentor'; text: string }>;
  state: MentorStudioState;
}): Promise<MentorAdvice> {
  const endpoint = resolveMentorEndpoint();
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 32000);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        lang: params.lang,
        message: params.message ?? '',
        history: params.history.slice(-8),
        state: params.state,
      }),
    });

    const payload = (await res.json().catch(() => null)) as {
      ok?: boolean;
      mentor?: MentorAdvice;
      error?: string;
    } | null;

    if (!res.ok || !payload?.ok || !payload.mentor) {
      throw new Error(
        payload?.error ||
          (params.lang === 'en'
            ? 'AI Mentor could not respond right now.'
            : 'ИИ-наставник не смог ответить. Попробуйте ещё раз.')
      );
    }

    return payload.mentor;
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(
        params.lang === 'en'
          ? 'Mentor request timed out. Please retry.'
          : 'Превышено время ожидания ответа наставника. Повторите попытку.'
      );
    }
    throw err instanceof Error
      ? err
      : new Error(
          params.lang === 'en' ? 'Network error reaching mentor.' : 'Ошибка связи с сервером наставника.'
        );
  } finally {
    window.clearTimeout(timer);
  }
}
