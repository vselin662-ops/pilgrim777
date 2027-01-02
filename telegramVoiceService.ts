import { GoogleGenAI } from '@google/genai';

const ALLOWED_VOICES = new Set(['Charon', 'Kore', 'Fenrir', 'Puck', 'Zephyr']);

// Dedicated v1beta client required by @google/genai >= 3.0.0 for STT and TTS models.
let cachedAudioClient: { key: string; client: GoogleGenAI } | null = null;

function getAudioClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!cachedAudioClient || cachedAudioClient.key !== apiKey) {
    cachedAudioClient = {
      key: apiKey,
      client: new GoogleGenAI({
        apiKey,
        apiVersion: 'v1beta',
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      }),
    };
  }
  return cachedAudioClient.client;
}

export async function transcribeAudioBuffer(
  audioBuffer: Buffer,
  mimeType = 'audio/ogg'
): Promise<string | null> {
  if (!audioBuffer || audioBuffer.length === 0) return null;
  const audioAi = getAudioClient();
  if (!audioAi) {
    console.warn('[TelegramVoice] STT unavailable: GEMINI_API_KEY is not set');
    return null;
  }

  try {
    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        {
          type: 'audio',
          data: audioBuffer.toString('base64'),
          mime_type: mimeType,
        },
        {
          type: 'text',
          text: 'Transcribe this speech accurately in its original language. Return only the spoken text.',
        },
      ],
      store: false,
    });
    const text = interaction.output_text?.trim() ?? '';
    return text.length > 0 ? text : null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'STT error';
    console.error('[TelegramVoice] STT failed:', msg);
    return null;
  }
}

export async function synthesizeForChat(
  _chatId: string,
  text: string
): Promise<Buffer | null> {
  const cleaned = text.trim();
  if (!cleaned) return null;
  const audioAi = getAudioClient();
  if (!audioAi) {
    console.warn('[TelegramVoice] TTS unavailable: GEMINI_API_KEY is not set');
    return null;
  }

  const configuredVoice = process.env.TELEGRAM_TTS_VOICE?.trim() || 'Kore';
  const voice = ALLOWED_VOICES.has(configuredVoice) ? configuredVoice : 'Kore';
  const safeText = cleaned.slice(0, 1200);

  try {
    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: safeText,
          annotations: [
            {
              type: 'speech_metadata',
              style: 'Тёплый, спокойный, уважительный и добрый голос, естественная русская речь без спешки',
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: 'ru-RU',
            voice,
          },
        ],
      },
      store: false,
    });

    const data = interaction.output_audio?.data;
    if (!data) return null;
    const buf = Buffer.from(data, 'base64');
    return buf.length > 0 ? buf : null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'TTS error';
    console.error('[TelegramVoice] TTS failed:', msg);
    return null;
  }
}
