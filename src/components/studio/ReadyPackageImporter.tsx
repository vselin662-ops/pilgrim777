import { type ChangeEvent, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  FileText,
  ImagePlus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { formatRuntimeSeconds, makeId } from '../../data/filmStudioConfig';
import {
  applyCrewDraftToProject,
  requestFilmCrew,
} from '../../services/filmCrewService';
import type { CrewDraftPayload, CriticAuditPayload } from '../../services/filmCrewPrompt';
import {
  buildProjectFromParsedReady,
  buildReadyTemplateText,
  parseReadyPackage,
  type ReadyFrameUpload,
  type ReadyHeroUpload,
} from '../../services/readyPackageParser';
import type { FilmProject } from '../../types/filmStudio';
import type { AppLanguage } from '../../types/piligrim';
import { readAndCompressImage } from '../../utils/imageResize';

interface ReadyPackageImporterProps {
  lang: AppLanguage;
  onBack: () => void;
  onImportProject: (project: FilmProject) => void;
}

export function ReadyPackageImporter({
  lang,
  onBack,
  onImportProject,
}: ReadyPackageImporterProps) {
  const isEn = lang === 'en';
  const [rawText, setRawText] = useState('');
  const [heroUploads, setHeroUploads] = useState<ReadyHeroUpload[]>([]);
  const [frameUploads, setFrameUploads] = useState<ReadyFrameUpload[]>([]);
  const [isAuditing, setIsAuditing] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditedResult, setAuditedResult] = useState<{
    draft: CrewDraftPayload;
    audit: CriticAuditPayload;
    autoCorrected: boolean;
  } | null>(null);

  const parsed = useMemo(
    () =>
      parseReadyPackage({
        rawText,
        heroUploads,
        frameUploads,
        lang,
      }),
    [frameUploads, heroUploads, lang, rawText]
  );

  const hasContent = Boolean(
    rawText.trim() || heroUploads.length > 0 || frameUploads.length > 0
  );

  const totalSec = parsed.shots.reduce((sum, s) => sum + (s.durationSec || 4), 0);

  const handleTextFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const content = await file.text();
      setRawText(content);
      setAuditedResult(null);
      setAuditError(null);
    } catch {
      setAuditError(
        isEn ? 'Could not read selected file.' : 'Не удалось прочитать выбранный файл.'
      );
    }
  };

  const handleHeroPhotosUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!files.length) return;
    try {
      const processed = await Promise.all(
        files.slice(0, 10).map(async (f, idx) => {
          const dataUrl = await readAndCompressImage(f, 560, 0.82);
          const cleanName = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
          return {
            id: makeId('hup'),
            name: cleanName || (isEn ? `Hero ${heroUploads.length + idx + 1}` : `Герой ${heroUploads.length + idx + 1}`),
            anchorText: '',
            avatarDataUrl: dataUrl,
          };
        })
      );
      setHeroUploads((prev) => [...prev, ...processed]);
    } catch {
      setAuditError(
        isEn ? 'Could not read hero photo(s).' : 'Не удалось загрузить фото персонажей.'
      );
    }
  };

  const handleFramePhotosUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!files.length) return;
    try {
      const processed = await Promise.all(
        files.slice(0, 24).map(async (f, idx) => {
          const dataUrl = await readAndCompressImage(f, 760, 0.82);
          return {
            id: makeId('fup'),
            label: f.name || `#${frameUploads.length + idx + 1}`,
            dataUrl,
          };
        })
      );
      setFrameUploads((prev) => [...prev, ...processed]);
    } catch {
      setAuditError(
        isEn ? 'Could not read frame image(s).' : 'Не удалось загрузить кадры.'
      );
    }
  };

  const handleDirectImport = () => {
    if (!hasContent) return;
    const project = buildProjectFromParsedReady(parsed, rawText, lang);
    onImportProject(project);
  };

  const handleRunVerbatimQc = async () => {
    if (!rawText.trim() || isAuditing) return;
    setIsAuditing(true);
    setAuditError(null);
    setAuditedResult(null);

    try {
      const heroHints = heroUploads.length
        ? `\n\n[Uploaded Hero Anchors]\n${heroUploads
            .map((h, i) => `${i + 1}. ${h.name}${h.anchorText ? `: ${h.anchorText}` : ''}`)
            .join('\n')}`
        : '';

      const res = await requestFilmCrew({
        prompt: `${rawText.trim()}${heroHints}`,
        history: [],
        mode: 'preserve_import',
        lang,
      });
      setAuditedResult(res);
    } catch (err: unknown) {
      setAuditError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Failed to run QC audit.'
            : 'Не удалось выполнить проверку ОТК.'
      );
    } finally {
      setIsAuditing(false);
    }
  };

  const handleApproveAudited = () => {
    if (!auditedResult) return;
    const baseProject = applyCrewDraftToProject({
      draft: auditedResult.draft,
      audit: auditedResult.audit,
      autoCorrected: auditedResult.autoCorrected,
      lang,
    });

    // Attach uploaded user photos onto mapped characters & shots
    const mergedCharacters = [...baseProject.characters];
    heroUploads.forEach((up, idx) => {
      const nameLow = up.name.trim().toLowerCase();
      const hitIdx = mergedCharacters.findIndex(
        (c, cIdx) => (nameLow && c.name.trim().toLowerCase() === nameLow) || cIdx === idx
      );
      if (hitIdx >= 0) {
        mergedCharacters[hitIdx] = {
          ...mergedCharacters[hitIdx],
          avatarDataUrl: up.avatarDataUrl,
        };
      } else {
        mergedCharacters.push({
          id: makeId('chr'),
          name: up.name,
          role: isEn ? 'Locked Anchor' : 'Готовый якорь',
          age: '',
          appearance: up.anchorText,
          costume: '',
          voiceProfile: '',
          avatarDataUrl: up.avatarDataUrl,
          notes: '',
        });
      }
    });

    const mergedShots = baseProject.shots.map((sh, idx) => {
      const frame = frameUploads[idx];
      return frame
        ? { ...sh, startFrameUrl: sh.startFrameUrl || frame.dataUrl, status: 'keyframe' as const }
        : sh;
    });

    onImportProject({
      ...baseProject,
      characters: mergedCharacters,
      shots: mergedShots,
      activeStep: 'storyboard',
    });
  };

  const handleDownloadTemplate = () => {
    const template = buildReadyTemplateText(lang);
    const blob = new Blob([template], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = isEn ? 'ready_production_template.txt' : 'shablon_gotovogo_paketa.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-28 lg:pb-12 space-y-6">
      {/* Header */}
      <header className="border-b border-white/[0.08] pb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-3xl">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[36px] text-xs font-medium text-[#C8B99B] hover:text-[#FFF3D6] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{isEn ? 'Back to Studio' : '← На главную студии'}</span>
          </button>

          <h1 className="font-luxury text-2xl sm:text-3xl lg:text-4xl font-semibold text-[#FFF8EB]">
            {isEn ? 'Bring Your Own Script & Prompts' : 'Прямой загрузчик: свой сценарий и промпты'}
          </h1>
          <p className="text-xs sm:text-sm text-[#A8A095] leading-relaxed">
            {isEn
              ? 'Already have locked character anchors, full shot list, and authored prompts from Shot 1 to final cut? Paste or upload your package here — we preserve every prompt verbatim with zero unwanted rewriting.'
              : 'Если у вас уже есть готовый сценарий, якоря внешности и прописанные промпты от первого дубля до последнего — загрузите их напрямую. Студия перенесёт ваш текст 1-в-1 без генерации с нуля.'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadTemplate}
          className="min-h-[40px] px-4 rounded-xl bg-[#0E1320] hover:bg-[#151D31] border border-white/[0.1] text-xs font-medium text-[#DFD8CA] inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5 text-[#E7CFA2]" />
          <span>{isEn ? 'Template (.txt)' : 'Скачать шаблон (.txt)'}</span>
        </button>
      </header>

      {/* Main 2-Column Pro Import Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Author Source Material & Photo Lockers */}
        <section className="lg:col-span-7 space-y-5">
          {/* Script & Prompts Box */}
          <div className="rounded-2xl bg-[#0B0F18]/95 border border-white/[0.1] focus-within:border-[#D6B87C]/45 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#E7CFA2]">
                <FileText className="w-4 h-4 shrink-0" />
                <span>
                  {isEn
                    ? 'Script, Shot List & Prompts (.txt, .md, .json)'
                    : 'Сценарий, раскадровка и готовые промпты (.txt, .md, .json)'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="min-h-[34px] px-3 rounded-lg bg-[#141B2B] hover:bg-[#1E273D] border border-white/[0.08] text-xs font-medium text-[#F4EFE6] inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-[#E7CFA2]" />
                  <span>{isEn ? 'Upload File' : 'Загрузить файл'}</span>
                  <input
                    type="file"
                    accept=".txt,.md,.json,.csv,.fountain,text/plain,application/json"
                    onChange={(e) => void handleTextFileUpload(e)}
                    className="sr-only"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setRawText(buildReadyTemplateText(lang));
                    setAuditedResult(null);
                    setAuditError(null);
                  }}
                  className="min-h-[34px] px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-xs text-[#C8B99B] cursor-pointer"
                >
                  {isEn ? 'Load Example' : 'Пример формата'}
                </button>
              </div>
            </div>

            <textarea
              rows={11}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                setAuditedResult(null);
              }}
              placeholder={
                isEn
                  ? 'Paste your full script, character anchors (HERO_1), and exact shot prompts 01..N, or drop JSON here…'
                  : 'Вставьте готовый сценарий, якоря героев, реплики и готовые промпты шотов 01..N (или JSON проекта)…'
              }
              className="w-full rounded-xl bg-[#070A11] border border-white/[0.08] px-3.5 py-3 text-xs sm:text-sm text-[#F4EFE6] placeholder:text-[#7E7A72] outline-none resize-y leading-relaxed font-mono"
            />
          </div>

          {/* Bulk Hero Anchor Photos */}
          <div className="rounded-2xl bg-[#0B0F18]/90 border border-white/[0.08] p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-[#F4EFE6]">
                  {isEn
                    ? '1. Hero Anchor Portraits (Nano Banana 3)'
                    : '1. Готовые фото якорей персонажей (Nano Banana 3)'}
                </div>
                <p className="text-[11px] text-[#8F897F]">
                  {isEn
                    ? 'Name them to match your script characters — portraits stay locked untouched.'
                    : 'Укажите имя героя, и фото сразу привяжется к его карточке и всем репликам.'}
                </p>
              </div>

              <label className="min-h-[38px] px-3.5 rounded-xl bg-[#141B2B] hover:bg-[#1E273D] border border-white/[0.1] text-xs font-medium text-[#E7CFA2] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                <ImagePlus className="w-4 h-4" />
                <span>{isEn ? 'Add Hero Photos' : 'Загрузить героев'}</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => void handleHeroPhotosUpload(e)}
                  className="sr-only"
                />
              </label>
            </div>

            {heroUploads.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {heroUploads.map((hero) => (
                  <div
                    key={hero.id}
                    className="rounded-xl bg-[#070A11] border border-white/[0.08] p-2.5 flex items-center gap-3"
                  >
                    <img
                      src={hero.avatarDataUrl}
                      alt={hero.name}
                      className="w-12 h-12 rounded-lg object-cover shrink-0 border border-white/[0.12]"
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <input
                        type="text"
                        value={hero.name}
                        onChange={(e) =>
                          setHeroUploads((prev) =>
                            prev.map((h) =>
                              h.id === hero.id ? { ...h, name: e.target.value } : h
                            )
                          )
                        }
                        placeholder={isEn ? 'Hero name…' : 'Имя / Якорь…'}
                        className="w-full bg-transparent text-xs font-semibold text-[#F4EFE6] outline-none border-b border-white/[0.06] pb-0.5"
                      />
                      <input
                        type="text"
                        value={hero.anchorText}
                        onChange={(e) =>
                          setHeroUploads((prev) =>
                            prev.map((h) =>
                              h.id === hero.id ? { ...h, anchorText: e.target.value } : h
                            )
                          )
                        }
                        placeholder={isEn ? 'Wardrobe / age anchor…' : 'Приметы / костюм…'}
                        className="w-full bg-transparent text-[11px] text-[#A8A095] outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setHeroUploads((prev) => prev.filter((h) => h.id !== hero.id))
                      }
                      aria-label={isEn ? 'Remove' : 'Удалить'}
                      className="p-1.5 text-[#7E7A72] hover:text-rose-300 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Bulk Start Keyframes / Set References */}
          <div className="rounded-2xl bg-[#0B0F18]/90 border border-white/[0.08] p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-[#F4EFE6]">
                  {isEn
                    ? '2. Ready Start Frames / Set Photos (Shot 01 → N)'
                    : '2. Готовые кадры и локации (привязка 01 → N)'}
                </div>
                <p className="text-[11px] text-[#8F897F]">
                  {isEn
                    ? 'Attached sequentially onto Shot 01, 02, 03… ready for Frame→Frame / Veo / Luma.'
                    : 'Ложатся по порядку на Шот 01, 02, 03… для «Кадр → Кадр» и предпросмотра.'}
                </p>
              </div>

              <label className="min-h-[38px] px-3.5 rounded-xl bg-[#141B2B] hover:bg-[#1E273D] border border-white/[0.1] text-xs font-medium text-[#E7CFA2] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                <ImagePlus className="w-4 h-4" />
                <span>{isEn ? 'Add Frames' : 'Загрузить кадры'}</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => void handleFramePhotosUpload(e)}
                  className="sr-only"
                />
              </label>
            </div>

            {frameUploads.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5 pt-1">
                {frameUploads.map((frame, idx) => (
                  <div
                    key={frame.id}
                    className="relative rounded-lg overflow-hidden border border-white/[0.1] bg-[#070A11] aspect-video group"
                  >
                    <img
                      src={frame.dataUrl}
                      alt={frame.label}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-black/75 px-1.5 py-0.5 flex items-center justify-between text-[10px] font-mono text-[#FFF3D6]">
                      <span>#{String(idx + 1).padStart(2, '0')}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setFrameUploads((prev) => prev.filter((f) => f.id !== frame.id))
                        }
                        aria-label={isEn ? 'Remove frame' : 'Удалить кадр'}
                        className="text-[#C8B99B] hover:text-rose-300 cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right: Instant Verbatim Preview & Actions */}
        <aside className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl bg-[#0B0F18]/95 border border-white/[0.1] p-5 space-y-4 sticky top-4">
            <div className="space-y-1 border-b border-white/[0.07] pb-3">
              <div className="text-xs text-[#C8B99B]">
                {isEn ? 'Live Verbatim Structure' : 'Предпросмотр 1-в-1 (без искажений)'}
              </div>
              <h2 className="font-luxury text-xl font-semibold text-[#FFF8EB] truncate">
                {parsed.title}
              </h2>
              <div className="text-xs font-mono text-[#9B9488] tabular-nums">
                {parsed.characters.length} {isEn ? 'heroes' : 'героев'} · {parsed.shots.length}{' '}
                {isEn ? 'shots' : 'шотов'} · {formatRuntimeSeconds(totalSec)} · {parsed.aspectRatio}
              </div>
            </div>

            {!hasContent ? (
              <p className="text-xs sm:text-sm text-[#8F897F] leading-relaxed py-6">
                {isEn
                  ? 'Paste your script or upload hero/frame images on the left to inspect every preserved anchor and shot immediately.'
                  : 'Вставьте сценарий или загрузите фото якорей слева — здесь сразу появится точная карта ваших дублей от первого кадра до финала.'}
              </p>
            ) : (
              <div className="space-y-4 max-h-[360px] overflow-y-auto pr-1">
                {parsed.characters.length > 0 && (
                  <div className="space-y-1.5 text-xs">
                    <div className="font-semibold text-[#C8B99B]">
                      {isEn ? 'Character Anchors' : 'Якоря персонажей'}
                    </div>
                    {parsed.characters.map((c) => (
                      <div key={c.id} className="text-[#DFD8CA]">
                        <span className="font-semibold text-[#F4EFE6]">
                          {c.name}{c.age ? `, ${c.age}` : ''}
                        </span>
                        {c.appearance ? (
                          <span className="text-[#A8A095]"> — {c.appearance}</span>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}

                {parsed.shots.length > 0 && (
                  <div className="space-y-2 text-xs">
                    <div className="font-semibold text-[#C8B99B]">
                      {isEn ? 'Preserved Shot Sequence' : 'Последовательность шотов'}
                    </div>
                    <div className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
                      {parsed.shots.map((sh, idx) => (
                        <div key={sh.id} className="py-2 space-y-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-medium text-[#F4EFE6] truncate">
                              {String(idx + 1).padStart(2, '0')}. {sh.title}
                            </span>
                            <span className="font-mono text-[10px] text-[#E7CFA2] shrink-0 tabular-nums">
                              {sh.durationSec}s · {sh.recommendedModel}
                            </span>
                          </div>
                          <p className="text-[#A8A095] line-clamp-2 leading-relaxed">
                            {sh.visualPrompt}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Audited Result Card if Optional Verbatim QC was run */}
            {auditedResult && (
              <div className="rounded-xl bg-[#070A11] border border-[#D6B87C]/35 p-3.5 space-y-2.5 text-xs">
                <div className="flex items-center gap-2 font-semibold text-[#E7CFA2]">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    {isEn
                      ? 'QC & 4-Stem Sound Check Complete'
                      : 'ОТК и 4-дорожечный звук готовы (промпты сохранены)'}
                  </span>
                </div>
                <p className="text-[#DFD8CA] leading-relaxed">
                  {auditedResult.draft.showrunnerMessage}
                </p>
                {auditedResult.audit.summaryLine && (
                  <p className="text-[#9B9488]">{auditedResult.audit.summaryLine}</p>
                )}
                <button
                  type="button"
                  onClick={handleApproveAudited}
                  className="w-full min-h-[42px] px-4 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#080A0F] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {isEn
                      ? 'Approve QC & Open Project'
                      : 'Одобрить проверку ОТК и открыть проект'}
                  </span>
                </button>
              </div>
            )}

            {/* Real Error Banner */}
            {auditError && (
              <div className="rounded-xl bg-[#1D1215] border border-rose-400/30 p-3 flex items-center justify-between gap-2 text-xs text-[#F5C6CB]">
                <span>{auditError}</span>
                {rawText.trim() && (
                  <button
                    type="button"
                    onClick={() => void handleRunVerbatimQc()}
                    className="p-1.5 rounded-lg bg-white/[0.08] text-white cursor-pointer shrink-0"
                    aria-label={isEn ? 'Retry' : 'Повторить'}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {/* Action Buttons */}
            <div className="pt-2 border-t border-white/[0.07] space-y-2.5">
              <button
                type="button"
                disabled={!hasContent}
                onClick={handleDirectImport}
                className="w-full min-h-[46px] px-5 rounded-xl bg-[#D6B87C] hover:bg-[#E7CFA2] disabled:opacity-40 text-[#080A0F] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <span>
                  {isEn ? 'Import Verbatim Into Project' : 'Загрузить как есть в проект'}
                </span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>

              {rawText.trim().length > 0 && (
                <button
                  type="button"
                  disabled={isAuditing}
                  onClick={() => void handleRunVerbatimQc()}
                  className="w-full min-h-[42px] px-4 rounded-xl bg-[#141B2B] hover:bg-[#1E273D] disabled:opacity-50 border border-white/[0.1] text-xs font-medium text-[#E7CFA2] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    {isAuditing
                      ? isEn
                        ? 'Checking continuity & 4-stem audio…'
                        : 'ОТК проверяет стыки и 4 дорожки звука…'
                      : isEn
                        ? 'Run QC + 4-Stem Sound (Keep Prompts Intact)'
                        : 'Проверить ОТК и добавить 4 дорожки звука'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
