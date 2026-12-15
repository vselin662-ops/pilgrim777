import { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  MessageSquareQuote,
  Search,
  Share2,
  X,
} from 'lucide-react';
import {
  getCachedSynodalBible,
  loadFullSynodalBible,
  searchSynodalBible,
  type SynodalBook,
} from '../../data/synodalBibleService';
import type { ScriptureSyncPayload } from '../../types/messenger';

interface ScriptureSyncModalProps {
  open: boolean;
  peerTitle: string;
  currentUserName: string;
  syncedPassage: ScriptureSyncPayload | null;
  onSyncPassage: (payload: ScriptureSyncPayload) => void;
  onPostQuoteToChat?: (payload: ScriptureSyncPayload) => void;
  onClose: () => void;
}

export function ScriptureSyncModal({
  open,
  peerTitle,
  currentUserName,
  syncedPassage,
  onSyncPassage,
  onPostQuoteToChat,
  onClose,
}: ScriptureSyncModalProps) {
  const [books, setBooks] = useState<SynodalBook[]>(() => getCachedSynodalBible());
  const [bibleReady, setBibleReady] = useState<boolean>(() => getCachedSynodalBible().length >= 60);
  const [searchQuery, setSearchQuery] = useState('');
  const [bookId, setBookId] = useState<string>(syncedPassage?.bookId ?? 'ps');
  const [chapter, setChapter] = useState<number>(syncedPassage?.chapter ?? 22);
  const [verseNum, setVerseNum] = useState<number>(syncedPassage?.verse ?? 1);
  const [fontSize, setFontSize] = useState<number>(20);
  const [bookmarked, setBookmarked] = useState<boolean>(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void loadFullSynodalBible().then((loaded) => {
      if (!active) return;
      setBooks(loaded);
      setBibleReady(loaded.length >= 60);
    });
    return () => {
      active = false;
    };
  }, []);

  const book = useMemo(() => {
    return books.find((b) => b.id === bookId) ?? books[0];
  }, [books, bookId]);

  const otBooks = useMemo(() => books.filter((b) => b.t === 'ot'), [books]);
  const ntBooks = useMemo(() => books.filter((b) => b.t === 'nt'), [books]);

  const totalChapters = book?.c.length ?? 1;
  const safeChapter = Math.max(1, Math.min(totalChapters, chapter));
  const chapterVerses = useMemo(() => book?.c[safeChapter - 1] ?? [], [book, safeChapter]);
  const totalVerses = Math.max(1, chapterVerses.length);
  const safeVerse = Math.max(1, Math.min(totalVerses, verseNum));
  const activeText = chapterVerses[safeVerse - 1] ?? '';

  const searchHits = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return searchSynodalBible(books, searchQuery, 24);
  }, [books, searchQuery]);

  if (!open || !book) return null;

  const emitSelection = (targetBookId: string, targetChapter: number, targetVerse: number) => {
    const b = books.find((item) => item.id === targetBookId) ?? book;
    const chIdx = Math.max(0, Math.min(b.c.length - 1, targetChapter - 1));
    const chArr = b.c[chIdx] ?? [];
    const vIdx = Math.max(0, Math.min(chArr.length - 1, targetVerse - 1));
    const text = chArr[vIdx] ?? '';
    if (!text) return;

    onSyncPassage({
      bookId: b.id,
      bookTitle: b.title,
      chapter: chIdx + 1,
      verse: vIdx + 1,
      verseText: text,
      syncedBy: currentUserName,
    });
  };

  const handleBookSelect = (nextId: string) => {
    setBookId(nextId);
    setChapter(1);
    setVerseNum(1);
    emitSelection(nextId, 1, 1);
  };

  const handleChapterSelect = (nextCh: number) => {
    setChapter(nextCh);
    setVerseNum(1);
    emitSelection(book.id, nextCh, 1);
  };

  const handleSelectVerse = (nextV: number) => {
    setVerseNum(nextV);
    emitSelection(book.id, safeChapter, nextV);
  };

  const handleStepVerse = (delta: number) => {
    const next = safeVerse + delta;
    if (next >= 1 && next <= totalVerses) {
      setVerseNum(next);
      emitSelection(book.id, safeChapter, next);
    } else if (delta > 0 && safeChapter < totalChapters) {
      setChapter(safeChapter + 1);
      setVerseNum(1);
      emitSelection(book.id, safeChapter + 1, 1);
    } else if (delta < 0 && safeChapter > 1) {
      const prevLen = book.c[safeChapter - 2]?.length ?? 1;
      setChapter(safeChapter - 1);
      setVerseNum(prevLen);
      emitSelection(book.id, safeChapter - 1, prevLen);
    }
  };

  const handleJumpToHit = (bId: string, ch: number, v: number) => {
    setBookId(bId);
    setChapter(ch);
    setVerseNum(v);
    setSearchQuery('');
    emitSelection(bId, ch, v);
  };

  const handleSharePassage = () => {
    const text = `${book.title} ${safeChapter}:${safeVerse} — «${activeText}» (Синодальный перевод)`;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(() => {
        setNotice('Цитата скопирована в буфер обмена.');
        window.setTimeout(() => setNotice(null), 2200);
      }).catch(() => {});
    }
  };

  return (
    <div
      className="fixed inset-0 z-[95] bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Синодальный перевод Библии"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-xl bg-[#0B0E14] border border-[#D4AF37]/25 rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 space-y-4 max-h-[92vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header Bar matching clean standalone Bible reader UI */}
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#D4AF37]/12 border border-[#D4AF37]/35 flex items-center justify-center text-[#E5C158] shrink-0">
              <BookOpen className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[#F5F2EB] truncate">
                Синодальный перевод · 1876
              </h2>
              <p className="text-[11px] text-[#8C8881] truncate">
                {bibleReady ? `${books.length} канонических книг · Полный текст` : 'Загрузка текста...'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setFontSize((s) => Math.min(28, s + 2))}
              title="Увеличить шрифт"
              className="min-h-[36px] min-w-[36px] rounded-xl bg-[#141925] border border-white/[0.08] text-xs font-semibold text-[#E5C158] hover:bg-white/[0.06] cursor-pointer"
            >
              A+
            </button>
            <button
              type="button"
              onClick={() => setFontSize((s) => Math.max(14, s - 2))}
              title="Уменьшить шрифт"
              className="min-h-[36px] min-w-[36px] rounded-xl bg-[#141925] border border-white/[0.08] text-xs font-semibold text-[#E5C158] hover:bg-white/[0.06] cursor-pointer"
            >
              A-
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#8C8881] hover:text-[#F5F2EB] bg-[#141925] border border-white/[0.08] cursor-pointer ml-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search Bar */}
        <div className="relative">
          <Search className="w-4 h-4 text-[#8C8881] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Поиск по всем 66 книгам Ветхого и Нового Завета..."
            className="w-full min-h-[42px] pl-10 pr-9 rounded-xl bg-[#121622] border border-white/[0.08] focus:border-[#D4AF37]/50 text-xs text-[#F5F2EB] placeholder-[#7E7A72] outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Очистить"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8C8881] hover:text-[#F5F2EB] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {searchHits.length > 0 && (
          <div className="max-h-52 overflow-y-auto rounded-xl bg-[#090C12] border border-white/[0.08] divide-y divide-white/[0.05]">
            {searchHits.map((hit) => (
              <button
                key={`${hit.bookId}-${hit.chapter}-${hit.verse}`}
                type="button"
                onClick={() => handleJumpToHit(hit.bookId, hit.chapter, hit.verse)}
                className="w-full text-left px-3.5 py-2.5 hover:bg-white/[0.04] transition-colors cursor-pointer space-y-0.5"
              >
                <div className="text-[11px] font-semibold text-[#C9A84C]">
                  {hit.bookTitle} {hit.chapter}:{hit.verse}
                </div>
                <div className="text-xs text-[#DFD8CA] line-clamp-2">{hit.text}</div>
              </button>
            ))}
          </div>
        )}

        {/* Book, Chapter, Verse selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <select
            aria-label="Выбор книги"
            value={book.id}
            onChange={(e) => handleBookSelect(e.target.value)}
            className="sm:col-span-6 min-h-[44px] px-3 rounded-xl bg-[#121622] border border-white/[0.08] text-xs font-medium text-[#F5F2EB] outline-none"
          >
            {otBooks.length > 0 && (
              <optgroup label="Ветхий Завет" className="bg-[#0B0E14] text-[#C9A84C]">
                {otBooks.map((b) => (
                  <option key={b.id} value={b.id} className="bg-[#0B0E14] text-[#F5F2EB]">
                    {b.title}
                  </option>
                ))}
              </optgroup>
            )}
            {ntBooks.length > 0 && (
              <optgroup label="Новый Завет" className="bg-[#0B0E14] text-[#C9A84C]">
                {ntBooks.map((b) => (
                  <option key={b.id} value={b.id} className="bg-[#0B0E14] text-[#F5F2EB]">
                    {b.title}
                  </option>
                ))}
              </optgroup>
            )}
          </select>

          <select
            aria-label="Выбор главы"
            value={safeChapter}
            onChange={(e) => handleChapterSelect(Number(e.target.value))}
            className="sm:col-span-3 min-h-[44px] px-3 rounded-xl bg-[#121622] border border-white/[0.08] text-xs font-medium text-[#F5F2EB] outline-none"
          >
            {Array.from({ length: totalChapters }, (_, i) => i + 1).map((num) => (
              <option key={num} value={num} className="bg-[#0B0E14]">
                Глава {num}
              </option>
            ))}
          </select>

          <select
            aria-label="Выбор стиха"
            value={safeVerse}
            onChange={(e) => handleSelectVerse(Number(e.target.value))}
            className="sm:col-span-3 min-h-[44px] px-3 rounded-xl bg-[#121622] border border-white/[0.08] text-xs font-medium text-[#F5F2EB] outline-none"
          >
            {chapterVerses.map((_, i) => (
              <option key={i + 1} value={i + 1} className="bg-[#0B0E14]">
                Стих {i + 1}
              </option>
            ))}
          </select>
        </div>

        {/* Main Active Verse Card */}
        {activeText && (
          <div className="rounded-2xl bg-[#121724] border border-[#D4AF37]/35 p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between text-xs text-[#C9A84C] font-semibold border-b border-white/[0.06] pb-2.5">
              <span>
                {book.title} · Глава {safeChapter}, Стих {safeVerse}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBookmarked((v) => !v)}
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                    bookmarked ? 'bg-[#D4AF37] text-[#080A0F]' : 'text-[#8C8881] hover:text-[#F5F2EB]'
                  }`}
                  aria-label="В закладки"
                >
                  <Bookmark className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleSharePassage}
                  className="p-1.5 rounded-lg text-[#8C8881] hover:text-[#F5F2EB] transition-colors cursor-pointer"
                  aria-label="Поделиться стихом"
                >
                  <Share2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <blockquote
              style={{ fontSize: `${fontSize}px` }}
              className="font-luxury leading-[1.65] text-[#F9F6EE] font-medium"
            >
              «{activeText}»
            </blockquote>

            {notice && (
              <p className="text-xs text-[#E5C158] bg-[#0B0E14] px-3 py-1.5 rounded-lg text-center" role="status">
                {notice}
              </p>
            )}

            <div className="flex items-center gap-2 pt-1 border-t border-white/[0.06]">
              <button
                type="button"
                disabled={safeChapter <= 1 && safeVerse <= 1}
                onClick={() => handleStepVerse(-1)}
                className="flex-1 min-h-[44px] rounded-xl border border-white/[0.1] disabled:opacity-35 text-xs font-medium text-[#F5F2EB] inline-flex items-center justify-center gap-1.5 cursor-pointer hover:bg-white/[0.04]"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Предыдущий стих</span>
              </button>

              <button
                type="button"
                disabled={safeChapter >= totalChapters && safeVerse >= totalVerses}
                onClick={() => handleStepVerse(1)}
                className="flex-1 min-h-[44px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] disabled:opacity-35 text-xs font-semibold text-[#080A0F] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <span>Следующий стих</span>
                <ChevronRight className="w-4 h-4" />
              </button>

              {onPostQuoteToChat && (
                <button
                  type="button"
                  title="Отправить стих в чат"
                  onClick={() => {
                    onPostQuoteToChat({
                      bookId: book.id,
                      bookTitle: book.title,
                      chapter: safeChapter,
                      verse: safeVerse,
                      verseText: activeText,
                      syncedBy: currentUserName,
                    });
                    onClose();
                  }}
                  className="min-h-[44px] px-3.5 rounded-xl bg-[#171C2A] hover:bg-[#1F2537] border border-white/[0.08] text-xs font-medium text-[#DFD8CA] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <MessageSquareQuote className="w-4 h-4 text-[#C9A84C]" />
                  <span>В чат</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Full Chapter Reader Drawer */}
        <details className="rounded-xl bg-[#090C12] border border-white/[0.08] p-3.5">
          <summary className="text-xs font-medium text-[#C9A84C] cursor-pointer select-none">
            Читать главу {safeChapter} целиком ({book.title} · {totalVerses} стихов)
          </summary>
          <div className="mt-3 space-y-2 max-h-60 overflow-y-auto pr-1">
            {chapterVerses.map((text, idx) => {
              const v = idx + 1;
              const isActive = v === safeVerse;
              return (
                <button
                  key={v}
                  type="button"
                  onClick={() => {
                    setVerseNum(v);
                    emitSelection(book.id, safeChapter, v);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-xl text-xs leading-relaxed cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-[#D4AF37]/18 text-[#FFF6E0] border border-[#D4AF37]/45'
                      : 'text-[#CFC7B7] hover:bg-white/[0.04]'
                  }`}
                >
                  <span className="font-mono font-semibold text-[#C9A84C] mr-2">{v}</span>
                  <span>{text}</span>
                </button>
              );
            })}
          </div>
        </details>
      </div>
    </div>
  );
}
