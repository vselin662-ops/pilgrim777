import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppLanguage } from '../types/piligrim';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function useVoiceDictation(
  lang: AppLanguage,
  onFinalText: (text: string) => void
) {
  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const onFinalRef = useRef(onFinalText);

  useEffect(() => {
    onFinalRef.current = onFinalText;
  }, [onFinalText]);

  const isSupported = typeof window !== 'undefined' && getSpeechRecognitionCtor() !== null;

  const stop = useCallback(() => {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      try {
        rec.stop();
      } catch {
        // Ignore stop errors if already ended
      }
    }
    setIsListening(false);
    setInterimText('');
  }, []);

  const toggle = useCallback(() => {
    setError(null);
    if (isListening) {
      stop();
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError(
        lang === 'en'
          ? 'Voice dictation is not supported in this browser. Try Chrome, Edge, or Safari, or type your idea.'
          : 'Распознавание речи не поддерживается в этом браузере. Используйте Chrome, Edge или Safari либо введите текст.'
      );
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = lang === 'en' ? 'en-US' : 'ru-RU';
      rec.continuous = true;
      rec.interimResults = true;

      rec.onresult = (event) => {
        let interim = '';
        let finalChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const text = result?.[0]?.transcript ?? '';
          if (result.isFinal) {
            finalChunk += `${text} `;
          } else {
            interim += text;
          }
        }
        if (finalChunk.trim()) {
          onFinalRef.current(finalChunk.trim());
        }
        setInterimText(interim.trim());
      };

      rec.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setError(
            lang === 'en'
              ? 'Microphone access denied. Allow microphone permission in browser settings.'
              : 'Доступ к микрофону запрещён. Разрешите микрофон в настройках браузера.'
          );
        } else if (event.error === 'no-speech') {
          setError(
            lang === 'en' ? 'No speech detected. Try again.' : 'Речь не услышана. Попробуйте ещё раз.'
          );
        } else if (event.error !== 'aborted') {
          setError(
            lang === 'en'
              ? `Voice error: ${event.error}`
              : `Не удалось распознать речь (${event.error}).`
          );
        }
        setIsListening(false);
        setInterimText('');
      };

      rec.onend = () => {
        recognitionRef.current = null;
        setIsListening(false);
        setInterimText('');
      };

      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
    } catch {
      setError(
        lang === 'en'
          ? 'Could not start microphone.'
          : 'Не удалось запустить микрофон.'
      );
      setIsListening(false);
    }
  }, [isListening, lang, stop]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignore unmount errors
        }
      }
    };
  }, []);

  return {
    isSupported,
    isListening,
    interimText,
    error,
    clearError: () => setError(null),
    toggle,
    stop,
  };
}
