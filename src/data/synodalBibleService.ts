import { SYNODAL_STUDY_BOOKS } from './messengerData';
import type { ScriptureAnalogyRef } from '../types/messenger';

export interface SynodalBook {
  id: string;
  title: string;
  t: 'ot' | 'nt';
  c: string[][];
}

export interface BibleSearchHit {
  bookId: string;
  bookTitle: string;
  chapter: number;
  verse: number;
  text: string;
}

let cachedBible: SynodalBook[] | null = null;
let loadPromise: Promise<SynodalBook[]> | null = null;

function buildFallbackBooks(): SynodalBook[] {
  const idMap: Record<string, string> = {
    psalms: 'ps',
    john: 'john',
    proverbs: 'prov',
    corinthians1: '1cor',
  };
  return SYNODAL_STUDY_BOOKS.map((b) => {
    const chNums = Object.keys(b.chapters)
      .map(Number)
      .sort((a, bNum) => a - bNum);
    const maxCh = chNums[chNums.length - 1] || 1;
    const c: string[][] = Array.from({ length: maxCh }, (_, idx) => {
      const ch = b.chapters[idx + 1];
      if (!ch) return [];
      const maxV = ch.reduce((m, item) => Math.max(m, item.verse), 1);
      const arr = Array.from({ length: maxV }, () => '');
      for (const item of ch) {
        arr[item.verse - 1] = item.text;
      }
      return arr;
    });
    return {
      id: idMap[b.id] ?? b.id,
      title: b.title,
      t: b.id === 'psalms' || b.id === 'proverbs' ? 'ot' : 'nt',
      c,
    };
  });
}

export async function loadFullSynodalBible(): Promise<SynodalBook[]> {
  if (cachedBible) return cachedBible;
  if (!loadPromise) {
    loadPromise = fetch('./data/synodal_bible.json')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<SynodalBook[]>;
      })
      .then((data) => {
        if (Array.isArray(data) && data.length >= 60) {
          cachedBible = data;
          return data;
        }
        return buildFallbackBooks();
      })
      .catch(() => buildFallbackBooks());
  }
  return loadPromise;
}

export function getCachedSynodalBible(): SynodalBook[] {
  return cachedBible ?? buildFallbackBooks();
}

export function getVerseFromBible(
  books: SynodalBook[],
  bookId: string,
  chapter: number,
  verse: number
): string {
  const book = books.find((b) => b.id === bookId);
  if (!book) return '';
  const chArr = book.c[chapter - 1];
  if (!chArr) return '';
  return chArr[verse - 1] ?? '';
}

export function searchSynodalBible(
  books: SynodalBook[],
  query: string,
  limit = 24
): BibleSearchHit[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];

  const hits: BibleSearchHit[] = [];
  for (const book of books) {
    for (let chIdx = 0; chIdx < book.c.length; chIdx++) {
      const verses = book.c[chIdx];
      for (let vIdx = 0; vIdx < verses.length; vIdx++) {
        const text = verses[vIdx];
        if (!text) continue;
        if (text.toLowerCase().includes(q)) {
          hits.push({
            bookId: book.id,
            bookTitle: book.title,
            chapter: chIdx + 1,
            verse: vIdx + 1,
            text,
          });
          if (hits.length >= limit) return hits;
        }
      }
    }
  }
  return hits;
}

interface CrossRefCluster {
  theme: string;
  keywords: string[];
  refs: Array<{ bookId: string; chapter: number; verse: number }>;
}

// Curated canonical Old <-> New Testament & thematic analogy clusters across the Synodal Bible
const CROSS_REF_CLUSTERS: CrossRefCluster[] = [
  {
    theme: 'Сотворение мира и Предвечное Слово',
    keywords: ['в начале', 'сотворил', 'слово', 'небо и землю', 'свет'],
    refs: [
      { bookId: 'gen', chapter: 1, verse: 1 },
      { bookId: 'john', chapter: 1, verse: 1 },
      { bookId: 'john', chapter: 1, verse: 3 },
      { bookId: 'heb', chapter: 11, verse: 3 },
      { bookId: 'ps', chapter: 32, verse: 6 },
    ],
  },
  {
    theme: 'Пастырь, защита и водительство',
    keywords: ['пастырь', 'не убоюсь', 'злачных', 'долиною', 'овц', 'покров'],
    refs: [
      { bookId: 'ps', chapter: 22, verse: 1 },
      { bookId: 'john', chapter: 10, verse: 11 },
      { bookId: 'ps', chapter: 90, verse: 1 },
      { bookId: 'isa', chapter: 40, verse: 11 },
      { bookId: '1pet', chapter: 5, verse: 4 },
    ],
  },
  {
    theme: 'Вера, упование и путь праведный',
    keywords: ['верой', 'вера', 'надейся', 'уповаю', 'укрепит', 'не бойся', 'путь'],
    refs: [
      { bookId: 'prov', chapter: 3, verse: 5 },
      { bookId: 'heb', chapter: 11, verse: 1 },
      { bookId: 'isa', chapter: 41, verse: 10 },
      { bookId: 'rom', chapter: 8, verse: 28 },
      { bookId: 'josh', chapter: 1, verse: 9 },
    ],
  },
  {
    theme: 'Любовь Божия и спасение во Христе',
    keywords: ['возлюбил', 'любовь', 'милосерд', 'благодать', 'спасен', 'единородного', 'жизнь вечную'],
    refs: [
      { bookId: 'john', chapter: 3, verse: 16 },
      { bookId: '1cor', chapter: 13, verse: 4 },
      { bookId: 'rom', chapter: 5, verse: 8 },
      { bookId: '1john', chapter: 4, verse: 8 },
      { bookId: 'eph', chapter: 2, verse: 8 },
    ],
  },
  {
    theme: 'Мир Христов и покой сердца',
    keywords: ['мир мой', 'не смущается', 'успокою', 'тишина', 'обременен', 'покой'],
    refs: [
      { bookId: 'john', chapter: 14, verse: 27 },
      { bookId: 'matt', chapter: 11, verse: 28 },
      { bookId: 'phil', chapter: 4, verse: 7 },
      { bookId: 'isa', chapter: 26, verse: 3 },
      { bookId: 'ps', chapter: 4, verse: 9 },
    ],
  },
  {
    theme: 'Молитва, слово и духовная сила',
    keywords: ['молит', 'просите', 'светильник', 'слово твое', 'стучите', 'ответит'],
    refs: [
      { bookId: 'ps', chapter: 118, verse: 105 },
      { bookId: 'matt', chapter: 7, verse: 7 },
      { bookId: 'jer', chapter: 33, verse: 3 },
      { bookId: 'jas', chapter: 5, verse: 16 },
      { bookId: '1thess', chapter: 5, verse: 17 },
    ],
  },
  {
    theme: 'Церковь, единство и служение друг другу',
    keywords: ['двое или трое', 'лоза', 'ветви', 'друг друга', 'церков', 'тело христово'],
    refs: [
      { bookId: 'matt', chapter: 18, verse: 20 },
      { bookId: 'john', chapter: 15, verse: 5 },
      { bookId: 'gal', chapter: 6, verse: 2 },
      { bookId: 'eccl', chapter: 4, verse: 9 },
      { bookId: 'eph', chapter: 4, verse: 3 },
    ],
  },
  {
    theme: 'Мудрость, хранение сердца и верность',
    keywords: ['храни сердце', 'мудрост', 'крепкая башня', 'богобоязн', 'верный в малом'],
    refs: [
      { bookId: 'prov', chapter: 4, verse: 23 },
      { bookId: 'prov', chapter: 18, verse: 11 },
      { bookId: 'luke', chapter: 16, verse: 10 },
      { bookId: 'jas', chapter: 1, verse: 5 },
      { bookId: 'ps', chapter: 1, verse: 1 },
    ],
  },
  {
    theme: 'Испытания, огонь и избавление',
    keywords: ['огонь', 'буря', 'рове', 'льв', 'море', 'воды', 'помощь'],
    refs: [
      { bookId: 'dan', chapter: 3, verse: 92 },
      { bookId: 'isa', chapter: 43, verse: 2 },
      { bookId: 'mark', chapter: 4, verse: 39 },
      { bookId: 'ps', chapter: 120, verse: 1 },
      { bookId: '2cor', chapter: 12, verse: 9 },
    ],
  },
];

const STOP_STEMS = new Set([
  'чтобы',
  'который',
  'которая',
  'сказал',
  'говорит',
  'будет',
  'будут',
  'потому',
  'перед',
  'между',
  'тогда',
  'после',
  'через',
]);

/**
 * Returns live parallel Scripture analogies («аналогия этого местописания») for ANY verse
 * across the 66-book Synodal corpus — matching canonical cross-reference clusters AND
 * semantic root matches in different testaments/books.
 */
export function getPassageAnalogies(
  books: SynodalBook[],
  bookId: string,
  chapter: number,
  verse: number,
  verseText: string
): ScriptureAnalogyRef[] {
  const results: ScriptureAnalogyRef[] = [];
  const seen = new Set<string>([`${bookId}:${chapter}:${verse}`]);

  const tryAdd = (bId: string, ch: number, v: number, themeLabel: string) => {
    const key = `${bId}:${ch}:${v}`;
    if (seen.has(key)) return;
    const book = books.find((b) => b.id === bId);
    if (!book) return;
    const text = book.c[ch - 1]?.[v - 1];
    if (!text) return;
    seen.add(key);
    results.push({
      bookId: book.id,
      bookTitle: book.title,
      chapter: ch,
      verse: v,
      verseText: text,
      themeLabel,
    });
  };

  const lower = verseText.toLowerCase();

  // 1. Check direct membership or thematic keyword overlap in canonical clusters
  for (const cluster of CROSS_REF_CLUSTERS) {
    const isDirect = cluster.refs.some(
      (r) => r.bookId === bookId && r.chapter === chapter && r.verse === verse
    );
    const hasKeyword = cluster.keywords.some((kw) => lower.includes(kw));
    if (isDirect || hasKeyword) {
      for (const ref of cluster.refs) {
        if (ref.bookId !== bookId || ref.chapter !== chapter || ref.verse !== verse) {
          tryAdd(ref.bookId, ref.chapter, ref.verse, cluster.theme);
          if (results.length >= 4) return results;
        }
      }
    }
  }

  // 2. Semantic stem matching across OTHER books (prioritizing opposite Testament for rich OT <-> NT analogy!)
  const sourceBook = books.find((b) => b.id === bookId);
  const words = lower
    .replace(/[^а-яёa-z\s]/gi, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 5 && !STOP_STEMS.has(w))
    .slice(0, 6);

  if (words.length > 0 && results.length < 3) {
    const stems = words.map((w) => w.slice(0, Math.min(w.length, 5)));
    const orderedBooks = [...books].sort((a, b) => {
      if (!sourceBook) return 0;
      const aOpp = a.t !== sourceBook.t ? 0 : 1;
      const bOpp = b.t !== sourceBook.t ? 0 : 1;
      return aOpp - bOpp;
    });

    for (const candidateBook of orderedBooks) {
      if (candidateBook.id === bookId) continue;
      let bestMatch: { ch: number; v: number; text: string; score: number } | null = null;
      for (let chIdx = 0; chIdx < candidateBook.c.length; chIdx += candidateBook.c.length > 40 ? 2 : 1) {
        const chVerses = candidateBook.c[chIdx];
        for (let vIdx = 0; vIdx < chVerses.length; vIdx++) {
          const candText = chVerses[vIdx];
          if (!candText) continue;
          const cl = candText.toLowerCase();
          let score = 0;
          for (const st of stems) {
            if (cl.includes(st)) score++;
          }
          if (score >= 2 && (!bestMatch || score > bestMatch.score)) {
            bestMatch = { ch: chIdx + 1, v: vIdx + 1, text: candText, score };
          }
        }
        if (bestMatch && bestMatch.score >= 3) break;
      }
      if (bestMatch) {
        const label =
          sourceBook && candidateBook.t !== sourceBook.t
            ? candidateBook.t === 'nt'
              ? 'Новозаветная параллель'
              : 'Ветхозаветный прообраз'
            : 'Тематическая аналогия Писания';
        tryAdd(candidateBook.id, bestMatch.ch, bestMatch.v, label);
        if (results.length >= 3) break;
      }
    }
  }

  // 3. Fallback curated cornerstone verse if verse had very short/generic words
  if (results.length === 0) {
    tryAdd('ps', 118, 105, 'Слово Божие — светильник пути');
    tryAdd('john', 1, 1, 'Пролог о Предвечном Слове');
  }

  return results;
}
