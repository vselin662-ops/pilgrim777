import type { BibleVerse, VerseStudyPack } from '../types/piligrim';
import { DEEP_DIVES_BATCH_1 } from './deepDivesBatch1';
import { DEEP_DIVES_BATCH_2 } from './deepDivesBatch2';
import { DEEP_DIVES_BATCH_3 } from './deepDivesBatch3';

export const VERSE_DEEP_DIVES: Record<string, VerseStudyPack> = {
  ...DEEP_DIVES_BATCH_1,
  ...DEEP_DIVES_BATCH_2,
  ...DEEP_DIVES_BATCH_3,
};

export function getVerseStudy(verse: BibleVerse): VerseStudyPack | undefined {
  return verse.deepDive ?? VERSE_DEEP_DIVES[verse.reference];
}
