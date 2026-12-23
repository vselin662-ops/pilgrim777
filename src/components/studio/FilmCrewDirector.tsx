import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  ShieldCheck,
} from 'lucide-react';
import {
  applyCrewDraftToProject,
  projectToCrewContext,
  requestFilmCrew,
} from '../../services/filmCrewService';
import type { CrewDraftPayload, CriticAuditPayload } from '../../services/filmCrewPrompt';
import type { FilmProject } from '../../types/filmStudio';
import type { AppLanguage } from '../../types/piligrim';
import { useVoiceDictation } from '../../utils/studioVoice';

interface CrewTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  draft?: CrewDraftPayload;
  audit?: CriticAuditPayload;
  autoCorrected?: boolean;
  approved?: boolean;
}

interface FilmCrewDirectorProps {
  lang: AppLanguage;
  initialPrompt?: string;
  existingProject?: FilmProject | null;
  onBack: () => void;
  onApproveProject: (project: FilmProject) => void;
}

const PROGRESS_STAGES_RU = [
  'Продюсер и Сценарист собирают структуру и реплики…',
  'Стилист и Постановщик закрепляют внешность, свет и раскадровку…',
  'Звукорежиссёр раскладывает 4 дорожки 48 kHz (голос, Foley, атмосфера)…',
  'ОТК проверяет кадры на дрейф внешности, звук и стыковку…',
];

const PROGRESS_STAGES_EN = [
  'Producer & Writer shaping story arc and spoken beats…',
  'Stylist & Director locking identity, light, and shot routing…',
  'Sound Designer layering 48 kHz stems (DX, LipSync, Foley, Atmos)…',
  'QC Supervisor auditing for drift, mute rules, and pacing…',
];

export function FilmCrewDirector({
  lang,
  initialPrompt,
  existingProject,
  onBack,
  onApproveProject,
}: FilmCrewDirectorProps) {
  const isEn = lang === 'en';
  const [turns, setTurns] = useState<CrewTurn[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [stageIndex, setStageIndex] = useState(0);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [expandedAuditId, setExpandedAuditId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopy = async (key: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // Clipboard fallback unavailable
    }
  };

  const autoSubmittedRef = useRef(false);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const voice = useVoiceDictation(lang, (chunk) => {
    setInput((prev) => (prev.trim() ? `${prev.trim()} ${chunk}` : chunk));
  });

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turns, isLoading, errorText]);

  useEffect(() => {
    if (!isLoading) {
      setStageIndex(0);
      return;
    }
    const stages = isEn ? PROGRESS_STAGES_EN : PROGRESS_STAGES_RU;
    const timer = window.setInterval(() => {
      setStageIndex((prev) => (prev + 1 < stages.length ? prev + 1 : prev));
    }, 3400);
    return () => window.clearInterval(timer);
  }, [isLoading, isEn]);

  const sendPrompt = async (rawPrompt: string, appendUserTurn = true) => {
    const cleanPrompt = rawPrompt.trim();
    if (!cleanPrompt || isLoading) return;

    voice.stop();
    setErrorText(null);
    setLastFailedPrompt(null);

    const historySnapshot = turns.map((t) => ({ role: t.role, text: t.text }));

    if (appendUserTurn) {
      const userTurn: CrewTurn = {
        id: `usr_${Date.now()}`,
        role: 'user',
        text: cleanPrompt,
      };
      setTurns((prev) => [...prev, userTurn]);
      setInput('');
    }

    setIsLoading(true);
    try {
      const res = await requestFilmCrew({
        prompt: cleanPrompt,
        history: historySnapshot,
        projectContext: existingProject ? projectToCrewContext(existingProject) : undefined,
        lang,
      });

      const assistantTurn: CrewTurn = {
        id: `shw_${Date.now()}`,
        role: 'assistant',
        text: res.draft.showrunnerMessage,
        draft: res.draft,
        audit: res.audit,
        autoCorrected: res.autoCorrected,
      };
      setTurns((prev) => [...prev, assistantTurn]);
    } catch (err: unknown) {
      setErrorText(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Failed to reach Film Crew.'
            : 'Не удалось связаться с кинокомандой.'
      );
      setLastFailedPrompt(cleanPrompt);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const seed = initialPrompt?.trim();
    if (seed && !autoSubmittedRef.current) {
      autoSubmittedRef.current = true;
      void sendPrompt(seed, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt]);

  const handleApprove = (turn: CrewTurn) => {
    if (!turn.draft) return;
    setTurns((prev) => prev.map((t) => (t.id === turn.id ? { ...t, approved: true } : t)));
    const nextProject = applyCrewDraftToProject({
      draft: turn.draft,
      audit: turn.audit,
      autoCorrected: turn.autoCorrected,
      existingProject,
      lang,
    });
    onApproveProject(nextProject);
  };

  const stages = isEn ? PROGRESS_STAGES_EN : PROGRESS_STAGES_RU;

  const quickExamples = existingProject
    ? isEn
      ? [
          'Tighten dialogue pacing and route close-ups to muted Muse Video 2',
          'Add cold window lighting and full 4-stem cinema sound layers',
        ]
      : [
          'Сделай диалоги короче, а крупные планы переведи на немой Muse Video 2 + Sync Labs',
          'Добавь живой свет из окна и распиши все 4 дорожки кинозвука',
        ]
    : isEn
      ? [
          '30-second noir thriller in rain, one lone detective finding an old tape',
          '60-second warm drama inside an alpine cabin at dusk',
        ]
      : [
          'Напряжённый 30-секундный триллер под дождём: детектив находит старую кассету',
          'Тёплая драма на 45 секунд: отец и сын чинят старый маяк перед штормом',
        ];

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-28 lg:pb-8 min-h-[calc(100dvh-3.5rem)] flex flex-col justify-between gap-6">
      {/* Calm Editorial Masthead */}
      <header className="border-b border-white/[0.08] pb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <button
            type="button"
            onClick={() => {
              voice.stop();
              onBack();
            }}
            className="min-h-[36px] text-xs font-medium text-[#C8B99B] hover:text-[#FFF3D6] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>
              {existingProject
                ? isEn
                  ? `Back to “${existingProject.title}”`
                  : `← Вернуться в «${existingProject.title}»`
                : isEn
                  ? 'Studio Hub'
                  : 'На главную студии'}
            </span>
          </button>

          <h1 className="font-luxury text-2xl sm:text-3xl font-semibold text-[#FFF8EB] truncate">
            {isEn ? 'Film Crew · Chief Director' : 'Кинокоманда · Главный режиссёр'}
          </h1>
          <p className="text-xs sm:text-sm text-[#A8A095]">
            {isEn
              ? 'Producer · Writer · Stylist · DP · Sound · QC Supervisor working silently behind one calm console.'
              : 'Продюсер · Сценарист · Стилист · Постановщик · Звукорежиссёр · ОТК. Вы задаёте идею и только утверждаете итог.'}
          </p>
        </div>
      </header>

      {/* Main Conversation Stream */}
      <div className="flex-1 space-y-6">
        {turns.length === 0 && !isLoading && (
          <section className="py-6 sm:py-10 space-y-6">
            <div className="space-y-2 max-w-2xl">
              <div className="text-xs uppercase tracking-[0.18em] text-[#C8B99B]">
                {isEn ? 'Zero Technical Noise' : 'Без лишних настроек'}
              </div>
              <p className="text-base sm:text-lg text-[#F4EFE6] leading-relaxed">
                {existingProject
                  ? isEn
                    ? `Tell the crew what to improve or rewrite in “${existingProject.title}”. Your uploaded portraits and frames stay intact.`
                    : `Скажите своими словами, что доработать в проекте «${existingProject.title}». Ваши загруженные фото героев и кадров сохранятся.`
                  : isEn
                    ? 'Describe your scene or story in plain words. The crew drafts characters, shots, 2026 model routing, and 4-stem 48 kHz cinema sound, while QC fixes drift before you even see it.'
                    : 'Скажите голосом или напишите идею обычными словами. Команда соберёт героев, сцены, раскадровку с выбором моделей и чистый 48 kHz звук, а ОТК сам исправит нейро-брак до показа.'}
              </p>
            </div>

            <div className="space-y-2">
              <div className="text-xs text-[#8F897F]">
                {isEn ? 'Quick start ideas:' : 'Например:'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {quickExamples.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => void sendPrompt(sample, true)}
                    className="min-h-[46px] p-3.5 rounded-xl bg-[#0B0F18]/90 hover:bg-[#111726] border border-white/[0.08] hover:border-[#D6B87C]/35 text-left text-xs sm:text-sm text-[#DFD8CA] leading-snug transition-colors cursor-pointer"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {turns.map((turn) => {
          if (turn.role === 'user') {
            return (
              <div key={turn.id} className="flex justify-end">
                <div className="max-w-2xl rounded-2xl bg-[#161E31] border border-[#D6B87C]/25 px-4 py-3 text-sm sm:text-base text-[#FFF8EB] leading-relaxed">
                  {turn.text}
                </div>
              </div>
            );
          }

          const draft = turn.draft;
          const audit = turn.audit;
          const isAuditOpen = expandedAuditId === turn.id;
          const defectCount = audit?.defectsFound?.length ?? 0;

          return (
            <article
              key={turn.id}
              className="rounded-2xl bg-[#0B0F18]/95 border border-white/[0.1] p-5 sm:p-6 space-y-5"
            >
              {/* Chief Director Human Voice Summary */}
              <div className="space-y-2">
                <div className="text-xs font-medium text-[#E7CFA2]">
                  {isEn ? 'Chief Director Brief' : 'Решение Главного режиссёра'}
                </div>
                <p className="text-sm sm:text-base text-[#F4EFE6] leading-relaxed">
                  {turn.text}
                </p>
              </div>

              {/* Collapsible Crew + QC Verification Line */}
              {draft && (
                <div className="border-t border-b border-white/[0.07] py-3 space-y-3">
                  <button
                    type="button"
                    onClick={() => setExpandedAuditId(isAuditOpen ? null : turn.id)}
                    aria-expanded={isAuditOpen}
                    className="w-full min-h-[36px] flex items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <ShieldCheck className="w-4 h-4 text-[#E7CFA2] shrink-0" />
                      <span className="text-xs font-medium text-[#DFD8CA] truncate">
                        {turn.autoCorrected
                          ? isEn
                            ? `QC Supervisor caught & auto-fixed ${defectCount} issue(s) cleanly`
                            : `ОТК проверил сборку · ${defectCount} неточности исправлены командой до показа`
                          : isEn
                            ? 'QC Supervisor verified: identity, framing & 4-stem sound passed'
                            : 'ОТК подтвердил: внешность, планы и 4-дорожечный звук 48 kHz в норме'}
                      </span>
                    </div>
                    {isAuditOpen ? (
                      <ChevronUp className="w-4 h-4 text-[#9B9488] shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#9B9488] shrink-0" />
                    )}
                  </button>

                  {isAuditOpen && (
                    <div className="pt-2 space-y-3 text-xs leading-relaxed border-t border-white/[0.06]">
                      {draft.crewLog?.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[#C8B99B] font-semibold">
                            {isEn ? 'Crew decisions' : 'Решения кинокоманды'}
                          </div>
                          {draft.crewLog.map((entry, idx) => (
                            <div key={`${entry.role}-${idx}`} className="text-[#C8C1B4]">
                              <span className="font-semibold text-[#F4EFE6]">{entry.role}: </span>
                              <span>{entry.decision}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {audit && (
                        <div className="space-y-1.5 pt-2 border-t border-white/[0.05]">
                          <div className="text-[#C8B99B] font-semibold">
                            {isEn ? 'QC Audit details' : 'Протокол ОТК'}
                          </div>
                          {audit.summaryLine && (
                            <div className="text-[#DFD8CA]">{audit.summaryLine}</div>
                          )}
                          {audit.defectsFound?.map((def, i) => (
                            <div key={i} className="text-[#B8B1A5]">
                              <span className="text-[#E7CFA2] font-medium">{def.area}: </span>
                              <span>{def.issue} → {def.correction}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Ready Production Preview */}
              {draft && (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h2 className="font-luxury text-xl sm:text-2xl font-semibold text-[#FFF8EB]">
                        {draft.projectTitle}
                      </h2>
                      <span className="text-xs font-mono text-[#9B9488] tabular-nums">
                        {draft.genre} · {draft.aspectRatio} · {draft.shots.length}{' '}
                        {isEn ? 'shots' : 'шотов'}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-[#B8B1A5] leading-relaxed">
                      {draft.logline}
                    </p>
                  </div>

                  {/* Hero Locks & Locations Summary */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    {draft.characters.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="font-semibold text-[#C8B99B]">
                          {isEn ? 'Heroes (Nano Banana 3 lock)' : 'Герои (фиксация Nano Banana 3)'}
                        </div>
                        <div className="space-y-1.5 text-[#DFD8CA]">
                          {draft.characters.map((ch, idx) => (
                            <div key={idx}>
                              <span className="font-medium text-[#F4EFE6]">
                                {ch.name}{ch.age ? `, ${ch.age}` : ''}
                              </span>
                              {' · '}
                              <span className="text-[#A8A095]">
                                {ch.costume || ch.appearance}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {draft.locations.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="font-semibold text-[#C8B99B]">
                          {isEn ? 'Sets & Physical Light' : 'Локации и физический свет'}
                        </div>
                        <div className="space-y-1.5 text-[#DFD8CA]">
                          {draft.locations.map((loc, idx) => (
                            <div key={idx}>
                              <span className="font-medium text-[#F4EFE6]">{loc.name}</span>
                              {' · '}
                              <span className="text-[#A8A095]">
                                {loc.lighting} ({loc.palette})
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Horizontal Cinema Filmstrip + Detailed Shots */}
                  {draft.shots.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#C8B99B]">
                          {isEn ? 'Cinema Filmstrip & 2026 Model Routing' : 'Кинолента дублей и модели 2026'}
                        </span>
                        <span className="font-mono text-[11px] text-[#8F897F] tabular-nums">
                          {draft.shots.reduce((s, x) => s + (x.durationSec || 4), 0)}s total
                        </span>
                      </div>

                      {/* Tactile visual filmstrip strip */}
                      <div className="flex gap-2.5 overflow-x-auto pb-1.5">
                        {draft.shots.map((sh, idx) => (
                          <div
                            key={`strip-${idx}`}
                            className="w-44 shrink-0 rounded-xl bg-[#070A12] border border-white/[0.1] p-3 flex flex-col justify-between gap-2.5"
                          >
                            <div className="flex items-center justify-between text-[10px] font-mono text-[#E7CFA2] tabular-nums">
                              <span>
                                {String(idx + 1).padStart(2, '0')} · {sh.durationSec}s
                              </span>
                              <span className="text-[#9B9488] uppercase">{sh.cameraMove}</span>
                            </div>
                            <div className="text-xs font-medium text-[#FFF8EB] line-clamp-2 leading-snug">
                              {sh.title}
                            </div>
                            <div className="pt-1.5 border-t border-white/[0.06] flex items-center justify-between gap-1.5 text-[10px]">
                              <span className="font-mono text-[#C8B99B] truncate">
                                {sh.recommendedModel}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopy(
                                    `${turn.id}-sh-${idx}`,
                                    `[${sh.recommendedModel} · ${sh.durationSec}s · ${sh.cameraMove}]\n${sh.visualPrompt}${
                                      sh.dialogue ? `\nDX (${sh.speakerName || 'Voice'}): ${sh.dialogue}` : ''
                                    }`
                                  )
                                }
                                className="text-[#E7CFA2] hover:text-[#FFF8EB] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                              >
                                {copiedKey === `${turn.id}-sh-${idx}` ? (
                                  <Check className="w-3 h-3" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="divide-y divide-white/[0.06] border-t border-b border-white/[0.06]">
                        {draft.shots.map((sh, idx) => (
                          <div key={idx} className="py-2.5 space-y-1 text-xs">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <span className="font-medium text-[#F4EFE6]">
                                {String(idx + 1).padStart(2, '0')}. {sh.title}
                              </span>
                              <div className="flex items-center gap-2.5">
                                <span className="font-mono text-[11px] text-[#E7CFA2] tabular-nums">
                                  {sh.durationSec}s · {sh.plan} · {sh.shotMode} · {sh.recommendedModel}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopy(
                                      `${turn.id}-row-${idx}`,
                                      [
                                        sh.visualPrompt,
                                        sh.omniTimecode ? `Omni Timecode: ${sh.omniTimecode}` : '',
                                        sh.dialogue ? `DX (48kHz): ${sh.dialogue}` : '',
                                      ]
                                        .filter(Boolean)
                                        .join('\n')
                                    )
                                  }
                                  className="text-[11px] text-[#C8B99B] hover:text-[#FFF3D6] inline-flex items-center gap-1 cursor-pointer"
                                >
                                  {copiedKey === `${turn.id}-row-${idx}` ? (
                                    <>
                                      <Check className="w-3 h-3 text-[#E7CFA2]" />
                                      <span>{isEn ? 'Copied' : 'Скопировано'}</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      <span>{isEn ? 'Copy' : 'Промпт'}</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>
                            <p className="text-[#B8B1A5] leading-relaxed">{sh.visualPrompt}</p>
                            {sh.omniTimecode && (
                              <p className="text-[11px] font-mono text-[#9B9488] leading-relaxed">
                                {sh.omniTimecode}
                              </p>
                            )}
                            {sh.dialogue && (
                              <p className="text-[#FFF3D6] italic">
                                {sh.speakerName ? `${sh.speakerName}: ` : ''}«{sh.dialogue}»
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 4-Stem Cinema Sound Summary */}
                  {draft.soundCues.length > 0 && (
                    <div className="space-y-1.5 text-xs">
                      <div className="font-semibold text-[#C8B99B]">
                        {isEn ? '4-Stem Cinema Audio (48 kHz)' : 'Звук 48 kHz (4 раздельных слоя)'}
                      </div>
                      <div className="space-y-1 text-[#C8C1B4]">
                        {draft.soundCues.map((cue, idx) => (
                          <div key={idx}>
                            <span className="font-mono text-[11px] text-[#E7CFA2]">
                              {cue.tool}
                            </span>
                            {' · '}
                            <span className="text-[#F4EFE6]">{cue.title}</span>
                            {cue.mood ? ` — ${cue.mood}` : ''}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Approval & Quick Copy Footer */}
                  <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(
                          `${turn.id}-all`,
                          [
                            `${draft.projectTitle} (${draft.genre} · ${draft.aspectRatio})`,
                            draft.logline,
                            '',
                            ...draft.characters.map(
                              (c) => `HERO ${c.name} (${c.age}): ${c.appearance} | ${c.costume}`
                            ),
                            '',
                            ...draft.shots.map(
                              (sh, i) =>
                                `${String(i + 1).padStart(2, '0')}. [${sh.recommendedModel} · ${sh.durationSec}s] ${sh.visualPrompt}${
                                  sh.dialogue ? ` | DX: «${sh.dialogue}»` : ''
                                }`
                            ),
                          ].join('\n')
                        )
                      }
                      className="min-h-[40px] px-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-medium text-[#DFD8CA] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedKey === `${turn.id}-all` ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#E7CFA2]" />
                          <span>{isEn ? 'Full Pack Copied' : 'Весь пакет скопирован'}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-[#E7CFA2]" />
                          <span>{isEn ? 'Copy Production Pack' : 'Скопировать все промпты'}</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleApprove(turn)}
                      className={`min-h-[44px] px-5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                        turn.approved
                          ? 'bg-[#1D2B1F] text-[#B7E4C7] border border-[#52B788]/40'
                          : 'bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#080A0F]'
                      }`}
                    >
                      {turn.approved ? (
                        <>
                          <Check className="w-4 h-4 shrink-0" />
                          <span>{isEn ? 'Applied to Project' : 'Открыто в проекте'}</span>
                        </>
                      ) : (
                        <>
                          <span>
                            {existingProject
                              ? isEn
                                ? 'Approve & Apply Updates'
                                : 'Одобрить и обновить проект'
                              : isEn
                                ? 'Approve & Open Project'
                                : 'Одобрить и собрать в проект'}
                          </span>
                          <ArrowRight className="w-4 h-4 shrink-0" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </article>
          );
        })}

        {/* Clean Stepped Crew Working Checklist */}
        {isLoading && (
          <div className="rounded-2xl bg-[#0B0F18]/90 border border-[#D6B87C]/30 p-5 space-y-3">
            <div className="text-xs font-semibold text-[#E7CFA2]">
              {isEn ? 'Film Crew & QC Pipeline' : 'Работа кинокоманды и ОТК'}
            </div>
            <div className="space-y-2">
              {stages.map((label, idx) => {
                const done = idx < stageIndex;
                const active = idx === stageIndex;
                return (
                  <div
                    key={label}
                    className={`flex items-center gap-2.5 text-xs transition-colors ${
                      done
                        ? 'text-[#C8B99B]'
                        : active
                          ? 'text-[#FFF8EB] font-medium'
                          : 'text-[#6E6A63]'
                    }`}
                  >
                    <span className="w-4 h-4 inline-flex items-center justify-center shrink-0 font-mono text-[10px]">
                      {done ? <Check className="w-3.5 h-3.5 text-[#E7CFA2]" /> : `0${idx + 1}`}
                    </span>
                    <span>{label}</span>
                  </div>
                );
              })}
            </div>
            <div className="h-1 w-full rounded-full bg-white/[0.06] overflow-hidden">
              <div
                className="h-full bg-[#D6B87C] transition-all duration-500"
                style={{ width: `${Math.round(((stageIndex + 1) / stages.length) * 100)}%` }}
              />
            </div>
          </div>
        )}

        {/* Explicit Real Error State (never fake fallback) */}
        {errorText && (
          <div className="rounded-2xl bg-[#1D1215] border border-rose-400/30 p-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs sm:text-sm text-[#F5C6CB]">{errorText}</p>
            {lastFailedPrompt && (
              <button
                type="button"
                onClick={() => void sendPrompt(lastFailedPrompt, false)}
                className="min-h-[38px] px-3.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-[#FFF8EB] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isEn ? 'Retry' : 'Повторить'}</span>
              </button>
            )}
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Pinned Calm Voice + Text Composer */}
      <div className="sticky bottom-3 z-20 bg-[#070A11]/92 backdrop-blur-md border border-white/[0.12] focus-within:border-[#D6B87C]/45 rounded-2xl p-3 sm:p-4 shadow-[0_18px_50px_rgba(0,0,0,0.55)] space-y-2">
        {voice.isListening && voice.interimText && (
          <div className="text-xs text-[#E7CFA2] italic px-1">{voice.interimText}…</div>
        )}
        {voice.error && <div className="text-xs text-[#F0B49A] px-1">{voice.error}</div>}

        <div className="flex items-end gap-2.5">
          <button
            type="button"
            onClick={voice.toggle}
            aria-label={isEn ? 'Voice input' : 'Голосовой ввод'}
            aria-pressed={voice.isListening}
            className={`min-h-[44px] min-w-[44px] rounded-xl inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              voice.isListening
                ? 'bg-[#C94A4A] text-white'
                : 'bg-[#141B2B] hover:bg-[#1E273D] text-[#E7CFA2]'
            }`}
          >
            {voice.isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendPrompt(input, true);
              }
            }}
            placeholder={
              turns.length > 0
                ? isEn
                  ? 'Ask for changes (shorter scene, darker light, whisper voice)…'
                  : 'Что поправить? Например: «сделай тише музыку и добавь дождь по стеклу»…'
                : isEn
                  ? 'Say or write what kind of film or scene you want…'
                  : 'Скажите голосом или напишите идею фильма или сцены…'
            }
            className="flex-1 bg-transparent py-2 px-1 text-sm sm:text-base text-[#F4EFE6] placeholder:text-[#7E7A72] outline-none resize-none leading-snug"
          />

          <button
            type="button"
            disabled={!input.trim() || isLoading}
            onClick={() => void sendPrompt(input, true)}
            aria-label={isEn ? 'Send to crew' : 'Отправить кинокоманде'}
            className="min-h-[44px] px-4 sm:px-5 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] disabled:opacity-40 text-[#080A0F] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">{isEn ? 'Send' : 'Запустить'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
