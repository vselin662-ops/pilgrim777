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
      className="fixed inset-0 z-50 bg-black/82 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Совместное чтение Писания"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-[#0A0B0E] border border-[#D4AF37]/35 rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-4 max-h-[88vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.07] pb-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/35 flex items-center justify-center text-[#E5C158] shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-luxury text-xl font-semibold text-[#F5F2EB] truncate">
                Совместное чтение Писания
              </h2>
              <p className="text-xs text-[#C8A86B] truncate inline-flex items-center gap-1.5">
                <Radio className="w-3 h-3 shrink-0" />
                <span>Синхронизация с: {peerTitle}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть панель чтения Писания"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#9B9488] hover:text-[#F5F2EB] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Book and Chapter selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <select
            aria-label="Выбор книги Библии"
            value={book.id}
            onChange={(e) => handleBookSelect(e.target.value)}
            className="min-h-[44px] px-3 rounded-xl bg-[#12141C] border border-[#D4AF37]/25 text-xs font-medium text-[#F5F2EB] outline-none"
          >
            {SYNODAL_STUDY_BOOKS.map((b) => (
              <option key={b.id} value={b.id} className="bg-[#0A0B0E]">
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
                className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  activeChapter === num
                    ? 'bg-[#D4AF37] text-[#0A0B0E]'
                    : 'bg-[#12141C] border border-[#D4AF37]/20 text-[#CFC7B7] hover:border-[#D4AF37]/45'
                }`}
              >
                Глава {num}
              </button>
            ))}
          </div>
        </div>

        {/* Passage display */}
        {activeVerse && (
          <div className="bg-[#12141C] border border-[#D4AF37]/30 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between text-xs text-[#D4AF37] font-semibold">
              <span>
                {book.title} {activeChapter}:{activeVerse.verse}
              </span>
              <span className="text-[#9B9488] font-normal">Синодальный перевод</span>
            </div>

            <blockquote className="font-luxury text-xl leading-relaxed text-[#F5F2EB]">
              «{activeVerse.text}»
            </blockquote>

            {syncedPassage && (
              <div className="pt-2 border-t border-white/[0.06] text-[11px] text-[#A8A095]">
                Активно у обоих собеседников: <span className="text-[#E5C158]">{syncedPassage.bookTitle} {syncedPassage.chapter}:{syncedPassage.verse}</span>
              </div>
            )}
          </div>
        )}

        {/* Turn verses synchronously */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={safeIdx <= 0}
            onClick={() => handleStepVerse(-1)}
            className="flex-1 min-h-[44px] rounded-xl bg-[#12141C] hover:bg-[#191C28] border border-[#D4AF37]/25 disabled:opacity-40 text-xs font-medium text-[#F5F2EB] inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Предыдущий стих</span>
          </button>

          <button
            type="button"
            disabled={safeIdx >= verses.length - 1}
            onClick={() => handleStepVerse(1)}
            className="flex-1 min-h-[44px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] disabled:opacity-40 text-xs font-semibold text-[#0A0B0E] inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <span>Следующий стих</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
