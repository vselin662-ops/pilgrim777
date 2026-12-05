import { useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, Radio, X } from 'lucide-react';
import { SYNODAL_STUDY_BOOKS } from '../../data/messengerData';
import type { ScriptureSyncPayload } from '../../types/messenger';

interface ScriptureSyncModalProps {
  open: boolean;
  peerTitle: string;
  currentUserName: string;
  syncedPassage: ScriptureSyncPayload | null;
  onSyncPassage: (payload: ScriptureSyncPayload) => void;
  onClose: () => void;
}

export function ScriptureSyncModal({
  open,
  peerTitle,
  currentUserName,
  syncedPassage,
  onSyncPassage,
  onClose,
}: ScriptureSyncModalProps) {
  const initialBook =
    SYNODAL_STUDY_BOOKS.find((b) => b.id === syncedPassage?.bookId) ?? SYNODAL_STUDY_BOOKS[0];
  const initialChapterNums = Object.keys(initialBook.chapters).map(Number);
  const initialChapter =
    syncedPassage?.chapter && initialBook.chapters[syncedPassage.chapter]
      ? syncedPassage.chapter
      : initialChapterNums[0];

  const [bookId, setBookId] = useState(initialBook.id);
  const [chapter, setChapter] = useState(initialChapter);
  const [verseIdx, setVerseIdx] = useState(0);

  if (!open) return null;

  const book = SYNODAL_STUDY_BOOKS.find((b) => b.id === bookId) ?? SYNODAL_STUDY_BOOKS[0];
  const chapterNums = Object.keys(book.chapters).map(Number);
  const activeChapter = book.chapters[chapter] ? chapter : chapterNums[0];
  const verses = book.chapters[activeChapter] ?? [];
  const safeIdx = Math.min(verseIdx, Math.max(0, verses.length - 1));
  const activeVerse = verses[safeIdx] ?? verses[0];

  const broadcastChange = (nextBookId: string, nextChapter: number, nextIdx: number) => {
    const b = SYNODAL_STUDY_BOOKS.find((item) => item.id === nextBookId) ?? SYNODAL_STUDY_BOOKS[0];
    const chVerses = b.chapters[nextChapter] ?? [];
    const target = chVerses[nextIdx] ?? chVerses[0];
    if (!target) return;
    onSyncPassage({
      bookId: b.id,
      bookTitle: b.title,
      chapter: nextChapter,
      verse: target.verse,
      verseText: target.text,
      syncedBy: currentUserName,
    });
  };

  const handleBookSelect = (nextId: string) => {
    const b = SYNODAL_STUDY_BOOKS.find((item) => item.id === nextId) ?? SYNODAL_STUDY_BOOKS[0];
    const firstCh = Number(Object.keys(b.chapters)[0]);
    setBookId(nextId);
    setChapter(firstCh);
    setVerseIdx(0);
    broadcastChange(nextId, firstCh, 0);
  };

  const handleChapterSelect = (nextCh: number) => {
    setChapter(nextCh);
    setVerseIdx(0);
    broadcastChange(book.id, nextCh, 0);
  };

  const handleStepVerse = (delta: number) => {
    const next = Math.max(0, Math.min(verses.length - 1, safeIdx + delta));
    setVerseIdx(next);
    broadcastChange(book.id, activeChapter, next);
  };

  return (
    <div
      className="fixed inset-0 z-[95] bg-black/82 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Совместное чтение Писания"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-[#0D1017] border border-white/[0.1] rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 space-y-4 max-h-[88vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.07] pb-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <BookOpen className="w-5 h-5 text-[#C9A84C] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-lg font-semibold text-[#F5F2EB] truncate">
                Совместное чтение Писания
              </h2>
              <p className="text-xs text-[#8C8881] truncate inline-flex items-center gap-1.5">
                <Radio className="w-3 h-3 text-[#C9A84C] shrink-0" />
                <span>Синхронизация: {peerTitle}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть панель чтения Писания"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full text-[#8C8881] hover:text-[#F5F2EB] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <select
            aria-label="Выбор книги Библии"
            value={book.id}
            onChange={(e) => handleBookSelect(e.target.value)}
            className="min-h-[42px] px-3 rounded-xl bg-[#131723] border border-white/[0.08] text-xs font-medium text-[#F5F2EB] outline-none"
          >
            {SYNODAL_STUDY_BOOKS.map((b) => (
              <option key={b.id} value={b.id} className="bg-[#0D1017]">
                {b.title}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {chapterNums.map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => handleChapterSelect(num)}
                className={`min-h-[42px] px-3.5 rounded-xl text-xs font-medium whitespace-nowrap cursor-pointer transition-colors border ${
                  activeChapter === num
                    ? 'bg-[#D4AF37]/16 border-[#D4AF37]/60 text-[#E5C158]'
                    : 'bg-[#131723] border-white/[0.08] text-[#CFC7B7]'
                }`}
              >
                Глава {num}
              </button>
            ))}
          </div>
        </div>

        {activeVerse && (
          <div className="border-l-2 border-[#D4AF37] pl-4 py-1 space-y-2.5">
            <div className="flex items-center justify-between text-xs text-[#C9A84C] font-semibold">
              <span>
                {book.title} {activeChapter}:{activeVerse.verse}
              </span>
              <span className="text-[#8C8881] font-normal">Синодальный перевод</span>
            </div>

            <blockquote className="font-luxury text-xl leading-relaxed text-[#F5F2EB]">
              «{activeVerse.text}»
            </blockquote>

            {syncedPassage && (
              <div className="text-[11px] text-[#8C8881]">
                Открыто у обоих: <span className="text-[#C9A84C]">{syncedPassage.bookTitle} {syncedPassage.chapter}:{syncedPassage.verse}</span>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center gap-2.5 pt-2">
          <button
            type="button"
            disabled={safeIdx <= 0}
            onClick={() => handleStepVerse(-1)}
            className="flex-1 min-h-[44px] rounded-xl border border-white/[0.1] disabled:opacity-40 text-xs font-medium text-[#F5F2EB] inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Предыдущий</span>
          </button>

          <button
            type="button"
            disabled={safeIdx >= verses.length - 1}
            onClick={() => handleStepVerse(1)}
            className="flex-1 min-h-[44px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] disabled:opacity-40 text-xs font-semibold text-[#080A0F] inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <span>Следующий</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
