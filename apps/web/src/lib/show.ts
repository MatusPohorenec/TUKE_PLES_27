/** Pure logic of the ceremonial opening (waiting picture, then one narrated opening). No DOM, tested in show.test.ts. */
import { ARCHIVE, MILESTONES, type EventStatus, type ShowState } from '@ples/shared/constants';
import type { View } from '../globe/useGlobeScene.ts';

export type ShowPhase = 'normal' | 'waiting' | 'ceremony';

/** waiting: the waiting picture · ceremony: the narrated opening (only in a page that saw the waiting picture) */
export function showPhase(i: { show: ShowState; status: EventStatus; sawWaiting: boolean }): ShowPhase {
  if (i.status === 'closed') return 'normal';
  if (i.show === 'waiting') return 'waiting';
  if (i.show === 'started' && i.sawWaiting) return 'ceremony';
  return 'normal';
}

/**
 * The wall's view (null: no scene until the phase is known). The waiting picture is the flat map unless ?view keeps
 * one view (fixed), and the ceremony runs where the waiting picture was (the wall sets the cycle's view to the map
 * meanwhile); otherwise ?view, else the cycle's view.
 */
export function wallView(i: { known: boolean; waiting: boolean; fixed: View | null; cycle: View }): View | null {
  if (!i.known) return null;
  return i.fixed ?? (i.waiting ? '2d' : i.cycle);
}

export interface ShowClip { file: string; seconds: number }
/** music: 1–2 tracks, crossfaded; intro: a few words about TUKE after the music's opening, before the timeline starts */
export interface ShowManifest {
  music: ShowClip[];
  intro?: ShowClip & { text: string };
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

/**
 * How long a photo's slot lasts: its normal time, or its sentence (spoken from the moment the postcard starts to fly
 * in), a pause, the card's fly-out and the gap, never shorter than the normal time.
 */
export function photoSlotSeconds(sentence: ShowClip | null): number {
  if (!sentence) return ARCHIVE.photoSeconds;
  return Math.max(ARCHIVE.photoSeconds, sentence.seconds + SENTENCE_PAD + (ARCHIVE.leaveMs + ARCHIVE.gapMs) / 1000);
}

/**
 * Seconds the ceremony waits at its end for the sentence still speaking (speaking: ShowAudio.speakingFor(), its time
 * left by the audio clock), at most the longest sentence of the manifest (m: every clip of the ceremony). Read once:
 * the audio clock stops with the context (the output to the PA lost or replugged, the context suspended or
 * interrupted), so a wait that read it again until it says 0 could keep the guests, the QR panel and the cycle away
 * for the rest of the evening.
 */
export function voiceWait(speaking: number, m: ShowManifest | null): number {
  if (!m || !(speaking > 0)) return 0;
  const sentences = [...(m.intro ? [m.intro] : []), ...Object.values(m.milestones), ...Object.values(m.photos)];
  return Math.min(speaking, Math.max(0, ...sentences.map(c => c.seconds)));
}

/**
 * Seconds the ceremony stays in its guests' finale (from their summary, or the end of the wait for it) before the
 * evening goes on and the music fades. guests: the guests flying in now, 0 without the summary; music: the ceremony
 * has sound; flight: GUEST_FINALE_SECONDS. With the music the finale lasts as long when nobody flies in, so the music
 * still fades where it was fitted, after its final chord (`length` counts the finale always); without guests and
 * music the ceremony ends at once.
 */
export function finaleSeconds(guests: number, music: boolean, flight: number): number {
  return guests > 0 || music ? flight : 0;
}

/** At most this many music tracks are played (the second crossfades in before the first ends). */
export const MAX_TRACKS = 2;

function clipOf(v: unknown): ShowClip | null {
  if (!v || typeof v !== 'object') return null;
  const { file, seconds } = v as Record<string, unknown>;
  return typeof file === 'string' && file && typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0
    ? { file, seconds } : null;
}
const textOf = (v: unknown, key: string) => {
  const t = (v as Record<string, unknown>)[key];
  return typeof t === 'string' ? t : '';
};

/**
 * The fetched manifest.json, checked: entries without a file name or a length are left out, a missing part is empty
 * (music may also be one clip instead of a list), the intro is there only when it is valid. null if it is no object at
 * all, so lookups never throw.
 */
export function parseManifest(json: unknown): ShowManifest | null {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return null;
  const raw = json as Record<string, unknown>;
  const list = Array.isArray(raw.music) ? raw.music : raw.music ? [raw.music] : [];
  const music = list.map(clipOf).filter((c): c is ShowClip => c !== null);
  const intro = clipOf(raw.intro);
  const entries = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v) : []);
  const milestones: ShowManifest['milestones'] = {};
  for (const [year, v] of entries(raw.milestones)) {
    const c = clipOf(v);
    if (c) milestones[year] = { ...c, text: textOf(v, 'text') };
  }
  const photos: ShowManifest['photos'] = {};
  for (const [id, v] of entries(raw.photos)) {
    const c = clipOf(v);
    const caption = c && (v as Record<string, unknown>).caption;
    if (c && typeof caption === 'string') photos[id] = { ...c, caption, text: textOf(v, 'text') };
  }
  return { music, ...(intro ? { intro: { ...intro, text: textOf(raw.intro, 'text') } } : {}), milestones, photos };
}

/**
 * Only the clips that actually decoded, each with its decoded length (durationOf: seconds, or null when the file is
 * missing or broken), and at most MAX_TRACKS music tracks. The timing is planned from this, so a failed sentence
 * leaves its year or photo with the normal silent timing.
 */
export function keepClips(m: ShowManifest, durationOf: (file: string) => number | null): ShowManifest {
  const keep = <T extends ShowClip>(c: T): T | null => {
    const seconds = durationOf(c.file);
    return seconds !== null && seconds > 0 ? { ...c, seconds } : null;
  };
  const pick = <T extends ShowClip>(r: Record<string, T>) =>
    Object.fromEntries(Object.entries(r).flatMap(([k, c]) => { const k2 = keep(c); return k2 ? [[k, k2]] : []; })) as Record<string, T>;
  const intro = m.intro ? keep(m.intro) : null;
  return {
    music: m.music.map(keep).filter((c): c is ShowClip => c !== null).slice(0, MAX_TRACKS),
    ...(intro ? { intro } : {}),
    milestones: pick(m.milestones),
    photos: pick(m.photos),
  };
}

/** Seconds the places' part of each milestone year lasts at least: its sentence and a pause (planYears' minimum). */
export function sentenceMinimum(m: ShowManifest): Map<number, number> {
  const minimum = new Map<number, number>();
  for (const { year } of MILESTONES) {
    const s = milestoneSentence(m, year);
    if (s) minimum.set(year, s.seconds + SENTENCE_PAD);
  }
  return minimum;
}

/** Seconds the timeline holds per year for its archive photos: the slots of the first ARCHIVE.perYear photos. */
export function yearHolds<T extends { year: number }>(photos: readonly T[], slot: (p: T) => number): Map<number, number> {
  const counts = new Map<number, number>();
  const holds = new Map<number, number>();
  for (const p of photos) {
    const n = counts.get(p.year) ?? 0;
    counts.set(p.year, n + 1);
    if (n < ARCHIVE.perYear) holds.set(p.year, (holds.get(p.year) ?? 0) + slot(p));
  }
  return holds;
}

/** The ceremony's audio files: still loading, at least one clip decoded, or nothing to play (no manifest, no clip). */
export type SoundFiles = 'loading' | 'ready' | 'failed';

/** The technician's note in the waiting picture (?zvuk=1), until the sound is both unlocked and loaded. */
export function soundHint({ running, files }: { running: boolean; files: SoundFiles }): string | null {
  if (files === 'failed') return 'Zvuk: súbory sa nenačítali';
  if (!running) return 'Zvuk: klikni na stenu';
  return files === 'ready' ? null : 'Zvuk: načítava sa…';
}

/** When the opening was started, for /admin: „o 14:32" today, „8. 12. o 14:32" on another day (local time). */
export function startedAtLabel(iso: string, now: Date): string {
  const d = new Date(iso);
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const today = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  return today ? `o ${time}` : `${d.getDate()}. ${d.getMonth() + 1}. o ${time}`;
}
