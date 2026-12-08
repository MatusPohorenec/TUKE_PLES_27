/** Pure logic of the ceremonial opening (waiting picture, then one narrated opening). No DOM, tested in show.test.ts. */
import { ARCHIVE, type EventStatus, type ShowState } from '@ples/shared/constants';

export type ShowPhase = 'normal' | 'waiting' | 'ceremony';

/** waiting: the waiting picture · ceremony: the narrated opening (only in a page that saw the waiting picture) */
export function showPhase(i: { show: ShowState; status: EventStatus; sawWaiting: boolean }): ShowPhase {
  if (i.status === 'closed') return 'normal';
  if (i.show === 'waiting') return 'waiting';
  if (i.show === 'started' && i.sawWaiting) return 'ceremony';
  return 'normal';
}

export interface ShowClip { file: string; seconds: number }
/** music: 1–2 tracks, crossfaded */
export interface ShowManifest {
  music: ShowClip[];
  milestones: Record<string, ShowClip & { text: string }>;
  photos: Record<string, ShowClip & { caption: string; text: string }>;
}

/** A photo's sentence, only while the photo still has the caption it was recorded for. */
export function sentenceFor(m: ShowManifest | null, photo: { id: string; caption: string }): ShowClip | null {
  const s = m?.photos[photo.id];
  return s && s.caption === photo.caption ? s : null;
}

export function milestoneSentence(m: ShowManifest | null, year: number): ShowClip | null {
  return m?.milestones[String(year)] ?? null;
}

/** Silence kept around a sentence, seconds. */
export const SENTENCE_PAD = 0.6;

/** How long a photo's slot lasts: its normal time, or the sentence with the card's fly-in and fly-out around it. */
export function photoSlotSeconds(sentence: ShowClip | null): number {
  if (!sentence) return ARCHIVE.photoSeconds;
  return Math.max(ARCHIVE.photoSeconds,
    (ARCHIVE.enterMs + ARCHIVE.leaveMs) / 1000 + sentence.seconds + SENTENCE_PAD + ARCHIVE.gapMs / 1000);
}
