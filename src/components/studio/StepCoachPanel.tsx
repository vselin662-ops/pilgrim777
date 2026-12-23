import { useEffect, useState } from 'react';
import { ArrowRight, Check, Plus, Minus } from 'lucide-react';
import { getStepGuide, type StepCellActionId } from '../../data/filmStepGuides';
import type { FilmStepId } from '../../types/filmStudio';
import type { AppLanguage } from '../../types/piligrim';

interface StepCoachPanelProps {
  stepId: FilmStepId;
  lang: AppLanguage;
  onCellAction?: (actionId: StepCellActionId) => void;
}

const DONE_STORAGE_KEY = 'pilgrim_nagrani_coach_done_v1';

function loadDoneMap(): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(DONE_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export function StepCoachPanel({ stepId, lang, onCellAction }: StepCoachPanelProps) {
  const isEn = lang === 'en';
  const guide = getStepGuide(stepId, lang);

  // Strict 1-cell-at-a-time interaction: starts completely collapsed (zero wall of text!)
  const [openCellId, setOpenCellId] = useState<string | null>(null);
  const [doneMap, setDoneMap] = useState<Record<string, boolean>>(loadDoneMap);

  useEffect(() => {
    setOpenCellId(null);
  }, [stepId]);

  useEffect(() => {
    try {
      window.localStorage.setItem(DONE_STORAGE_KEY, JSON.stringify(doneMap));
    } catch {
      // Ignore storage quota errors
    }
  }, [doneMap]);

  const doneCount = guide.cells.filter((c) => doneMap[c.id]).length;

  const toggleDone = (cellId: string) => {
    setDoneMap((prev) => ({ ...prev, [cellId]: !prev[cellId] }));
  };

  return (
    <section
      aria-label={isEn ? 'Step-by-step interactive guide' : 'Пошаговые ячейки-инструкции'}
      className="space-y-2.5"
    >
      {/* Compact single-line header — zero box bloat */}
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-0.5">
        <div className="flex flex-wrap items-baseline gap-2.5 min-w-0">
          <span className="text-xs font-semibold text-[#E7CFA2]">
            {guide.title}
          </span>
          <span className="text-[11px] text-[#7E7A72] truncate">
            {guide.formulaLabel}: {guide.formulaText}
          </span>
        </div>
        <span className="text-[11px] font-mono text-[#9B9488] tabular-nums shrink-0">
          {doneCount} / {guide.cells.length}
        </span>
      </div>

      {/* Individual discrete interactive cells (strictly 1 open at a time) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {guide.cells.map((cell, idx) => {
          const isOpen = openCellId === cell.id;
          const isDone = Boolean(doneMap[cell.id]);
          const nextCell = guide.cells[idx + 1] ?? null;

          return (
            <div
              key={cell.id}
              className={`rounded-xl border transition-colors ${
                isOpen
                  ? 'sm:col-span-2 bg-[#0D1320] border-[#D6B87C]/45'
                  : isDone
                    ? 'bg-[#090D16]/80 border-[#D6B87C]/22 hover:border-[#D6B87C]/40'
                    : 'bg-[#090D16]/90 border-white/[0.08] hover:border-white/[0.2]'
              }`}
            >
              {/* Single crisp clickable cell row */}
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenCellId(isOpen ? null : cell.id)}
                className="w-full min-h-[46px] px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-left cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-5 h-5 rounded-md text-[10px] font-mono font-semibold inline-flex items-center justify-center shrink-0 tabular-nums ${
                      isDone
                        ? 'bg-[#D6B87C] text-[#080A0F]'
                        : isOpen
                          ? 'bg-[#D6B87C]/25 text-[#FFF3D6]'
                          : 'bg-white/[0.05] text-[#C8B99B]'
                    }`}
                  >
                    {isDone ? <Check className="w-3 h-3" /> : `0${idx + 1}`}
                  </span>
                  <span
                    className={`text-xs font-medium leading-snug truncate ${
                      isOpen
                        ? 'text-[#FFF3D6]'
                        : isDone
                          ? 'text-[#C8B99B]'
                          : 'text-[#E8DFCE]'
                    }`}
                  >
                    {cell.title}
                  </span>
                </div>

                {isOpen ? (
                  <Minus className="w-3.5 h-3.5 text-[#E7CFA2] shrink-0" />
                ) : (
                  <Plus className="w-3.5 h-3.5 text-[#7E7A72] shrink-0" />
                )}
              </button>

              {/* Expanded single-cell content — focused, concise, actionable */}
              {isOpen && (
                <div className="px-3.5 sm:px-4 pb-4 pt-2 border-t border-white/[0.06] space-y-3">
                  <p className="text-xs sm:text-sm text-[#DFD8CA] leading-relaxed">
                    {cell.detail}
                  </p>

                  {(cell.example || cell.warning || cell.proTool) && (
                    <div className="space-y-1.5 text-xs leading-relaxed">
                      {cell.proTool && (
                        <div>
                          <span className="font-semibold text-[#C8B99B]">
                            {isEn ? 'Pro stack: ' : 'Связка 2026: '}
                          </span>
                          <span className="text-[#E8DFCE] font-mono text-[11px]">{cell.proTool}</span>
                        </div>
                      )}
                      {cell.example && (
                        <div>
                          <span className="font-semibold text-[#E7CFA2]">
                            {isEn ? 'Example: ' : 'Пример: '}
                          </span>
                          <span className="text-[#C8C1B4]">{cell.example}</span>
                        </div>
                      )}
                      {cell.warning && (
                        <div>
                          <span className="font-semibold text-[#D99B8E]">
                            {isEn ? 'Avoid: ' : 'Важно: '}
                          </span>
                          <span className="text-[#A8A095]">{cell.warning}</span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {cell.actionId && cell.actionLabel && onCellAction && (
                        <button
                          type="button"
                          onClick={() => {
                            onCellAction(cell.actionId!);
                            setDoneMap((prev) => ({ ...prev, [cell.id]: true }));
                          }}
                          className="min-h-[36px] px-3.5 rounded-lg bg-[#D6B87C] hover:bg-[#E7CFA2] text-[#080A0F] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <span>{cell.actionLabel}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          toggleDone(cell.id);
                          if (!isDone && nextCell) {
                            setOpenCellId(nextCell.id);
                          } else if (!isDone) {
                            setOpenCellId(null);
                          }
                        }}
                        className="min-h-[36px] px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] text-xs font-medium text-[#DFD8CA] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Check className="w-3.5 h-3.5 text-[#E7CFA2]" />
                        <span>
                          {isDone
                            ? isEn
                              ? 'Mark undone'
                              : 'Снять отметку'
                            : nextCell
                              ? isEn
                                ? `Done → 0${idx + 2}`
                                : `Готово → 0${idx + 2}`
                              : isEn
                                ? 'Done'
                                : 'Готово'}
                        </span>
                      </button>
                    </div>

                    {nextCell && (
                      <button
                        type="button"
                        onClick={() => setOpenCellId(nextCell.id)}
                        className="text-xs text-[#C8B99B] hover:text-[#FFF3D6] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>{isEn ? `Next: 0${idx + 2}` : `Дальше: 0${idx + 2}`}</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
