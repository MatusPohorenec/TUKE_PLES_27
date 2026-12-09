/**
 * The wall: what the screen at the ball shows (/stena, with the ceremony's sound; / without), or in the student lobby
 * (/vestibul, its own database).
 * It runs as a kiosk (no links, no comment button, cursor hidden, screen awake); ?kiosk=0 shows the links for tests.
 * On a phone, where the QR panel makes no sense, a button leads to the form instead. ?k=CODE puts the event access
 * code into the QR link. The QR is the TUKE emblem like on the invitation; ?qr=plain shows a plain code instead
 * (bigger modules, in case the emblem reads badly from the hall).
 *
 * By default the wall alternates the flat map and the globe (the cycle below); ?view=2d or ?view=3d keeps one.
 * Guests' photos fly out of their lights as postcards (PhotoMoments); ?photos=0 leaves them out.
 * The opening holds at the years that have archive photos of TUKE (uploaded in /admin) and shows them; ?archive=0
 * leaves them out (the opening then runs as before).
 *
 * The ceremonial opening (the event's `show`, useShow): while it is `waiting` (the day of the ball) the wall shows the
 * dark world map from above, still, with only Košice's star and the title (nothing counted, no QR; ?view=3d: the dark
 * globe turning); when the admin starts it, this page plays the opening there and the cycle goes on from it (the map's
 * hold, then the globe). At the start the map zooms in to Košice over START_ZOOM_MS (MapScene.faceStart, during the
 * music's opening) and widens with the light as in every opening (the globe turns to its home view over Europe,
 * GlobeScene.faceStart, and stays still until the light leaves Europe). The QR panel (a phone's join button) stays away
 * from the waiting picture on, the guests' lights, their counter and their photos from the start, until the ceremony
 * has ended (its timeline through, the sentence speaking then finished, CEREMONY_TAIL). Then the guests' lights fly in
 * as its own finale while the QR panel and the guests' counter fade in, and the guests' photos sent before it come one
 * after another. A page opened after the start runs as normal.
 *
 * Sound on the screen (/stena; ?zvuk=0 leaves it out) or with ?zvuk=1: during the waiting picture the wall loads the
 * music and the spoken sentences (public/audio/otvaranie, ShowAudio) and, while the browser keeps audio locked, shows a
 * small hint (a click or key unlocks it; on /stena a click on its teaser before the day of the ball does too). The
 * ceremony then plays the music, after MUSIC_INTRO_MS a few words about TUKE (the intro, if recorded), then the
 * timeline with a sentence at each milestone and archive photo (each once), holding the timeline for them; the music
 * fades once the guests' finale has landed (as late with no guests: finaleSeconds). A start while the
 * files are still decoding waits for them a moment (SOUND_WAIT_MS); meanwhile the waiting picture stays (`holding`),
 * the map already zooming in (the globe turning home). Every other opening is silent with the normal timing, and so
 * is the ceremony when audio is still locked or nothing loaded (it keeps the ceremony's picture: no QR or guests until
 * its end).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ARCHIVE, ORIGIN } from '@ples/shared/constants';
import type { GlobePlace } from '@ples/shared';
import { GUEST_FINALE_SECONDS, type WallScene } from '../globe/core.ts';
import { MapScene } from '../globe/map2d.ts';
import { GlobeScene } from '../globe/scene.ts';
import { CROSSFADE_MS, useGlobeScene, type View } from '../globe/useGlobeScene.ts';
import { CountUp } from '../components/CountUp.tsx';
import { GlobeTooltip } from '../components/GlobeTooltip.tsx';
import { ArchiveMoments } from '../components/ArchiveMoments.tsx';
import { PhotoMoments } from '../components/PhotoMoments.tsx';
import { PlaceSpotlight, type Box, type Stage } from '../components/PlaceSpotlight.tsx';
import { QrCode } from '../components/QrCode.tsx';
import { Starfield } from '../components/Starfield.tsx';
import { useGlobeData } from '../lib/useGlobeData.ts';
import { useGuests } from '../lib/useGuests.ts';
import { useShow } from '../lib/useShow.ts';
import {
  finaleSeconds, keepClips, milestoneSentence, parseManifest, photoSlotSeconds, sentenceFor, sentenceMinimum, soundHint, voiceWait, wallView,
  SENTENCE_PAD, type ShowClip, type ShowManifest, type SoundFiles,
} from '../lib/show.ts';
import { ShowAudio } from '../lib/showAudio.ts';
import { holdsOf, useArchive, type ReadyArchivePhoto } from '../lib/useArchive.ts';
import { plural } from '../lib/format.ts';
import { useKiosk, wantsSound } from '../lib/kiosk.ts';
import { Link, kioskMode, queryParam, useVenue } from '../lib/router.tsx';
import { pageOf } from '../lib/venue.ts';
import './wall.css';

/** Counter labels in the right Slovak form for the number (1 krajina, 3 krajiny, 86 krajín); short: on a phone. */
const LABELS = {
  countries: (n: number) => ({ label: plural(n, 'krajina', 'krajiny', 'krajín') }),
  places: (n: number) => ({ label: plural(n, 'miesto', 'miesta', 'miest') }),
  institutions: (n: number) => ({
    label: plural(n, 'partnerská inštitúcia', 'partnerské inštitúcie', 'partnerských inštitúcií'),
    short: plural(n, 'inštitúcia', 'inštitúcie', 'inštitúcií'),
  }),
  guests: (n: number) => ({ label: plural(n, 'svetlo hosťa', 'svetlá hostí', 'svetiel hostí'), short: plural(n, 'svetlo', 'svetlá', 'svetiel') }),
};

/** 2D: the smallest the QR panel gets to keep lit places free, and the room it keeps around them (px). */
const JOIN_MIN_SCALE = 0.5;
const JOIN_PAD = 8;

/**
 * The cycle of the ball's wall: the flat map opens (the timeline 1952 → 2027) and stays for holdMs; its lights go
 * out (the timeline backwards) and it turns into the globe, which opens the same way and makes `turns` turns; its
 * lights go out, it faces Košice and opens out into the flat map, which flies in to Košice, and it starts over.
 * On site without a new deploy: ?hold=<minutes> and ?turns=<number>; ?cycle=fast for a quick test.
 */
const CYCLE = { holdMs: 30 * 60_000, turns: 3, fadeS: 20 };
const FAST_CYCLE = { holdMs: 15_000, turns: 0.3, fadeS: 9 };
function cycleTiming() {
  const base = queryParam('cycle') === 'fast' ? FAST_CYCLE : CYCLE;
  const hold = Number(queryParam('hold')), turns = Number(queryParam('turns'));
  return { ...base, ...(hold > 0 ? { holdMs: hold * 60_000 } : {}), ...(turns > 0 ? { turns } : {}) };
}

/** The folder of the ceremony's audio files and its manifest (apps/web/public/audio/otvaranie). */
const AUDIO_BASE = `${import.meta.env.BASE_URL}audio/otvaranie/`;
/** Seconds the ceremony's music fades out after the guests' finale. */
const MUSIC_FADE_S = 3;
const NO_MINIMUM: ReadonlyMap<number, number> = new Map();
/** A ceremony that starts while the audio is still decoding waits for it at most this long (ms). */
const SOUND_WAIT_MS = 4000;
/** With music the ceremony's intro sentence (or, without one, its timeline) starts this long after the music (ms). */
const MUSIC_INTRO_MS = 3000;
/** Seconds the ceremony waits after its timeline (and the sentence speaking then) before the guests' lights fly in. */
const CEREMONY_TAIL = 1.5;
/** The guests' lights come with the summary a moment after the ceremony; their finale waits for it at most this long (ms). */
const GUESTS_WAIT_MS = 4000;

/** Screen boxes of the elements that exist and have a size (hidden panels on narrow screens have none). */
function boxesOf(selectors: string[]): Box[] {
  return selectors.flatMap(sel => {
    const r = document.querySelector(sel)?.getBoundingClientRect();
    return r && r.height > 0 ? [r] : [];
  });
}

export default function Wall() {
  const kiosk = kioskMode(pageOf(location.pathname));
  const venue = useVenue();
  const slug = queryParam('event') ?? venue.event;
  const code = queryParam('k');
  // without ?view the flat map and the globe take turns (the cycle); ?view=2d or ?view=3d keeps one of them
  const viewParam = queryParam('view');
  const queryView: View | null = viewParam === '2d' || viewParam === '3d' ? viewParam : null;
  const [cycleView, setCycleView] = useState<View>('2d');
  // the guest lights are drawn into the scene only outside the waiting picture (set below, once the phase is known);
  // the feed polls meanwhile, since it brings the event that decides the phase
  const [guestScene, setGuestScene] = useState<WallScene | null>(null);
  const guests = useGuests(guestScene, slug, { feedWithoutScene: true });
  const showInfo = useShow(guests.event);
  const waiting = showInfo.known && showInfo.phase === 'waiting';
  // the ceremony has been started but waits for its sound (decoding, the music's intro, the intro sentence): the
  // waiting picture's map, zoomed in to Košice (the globe turned to it), with only Košice's star
  const [holding, setHolding] = useState(false);
  const dark = waiting || holding;
  /** the next opening is the ceremony (set by the waiting picture, taken by the opening) */
  const ceremonyNext = useRef(false);
  // the ceremonial opening on this page: running from its start until its timeline is through (no QR panel, no guests'
  // lights, counter or photos), then guests: their lights fly in as its finale while the QR panel and the counter come
  // back; then the evening as usual. Running also in the render where the phase has just turned to the ceremony,
  // before the opening has taken it, so no guest light reaches the scene in between.
  const [ceremonyStep, setCeremonyStep] = useState<'none' | 'running' | 'guests'>('none');
  /** a ceremony has ended on this page: the guests' photos sent before it (on the day of the ball) come as new ones */
  const afterCeremony = useRef(false);
  const ceremonyRunning = ceremonyStep === 'running' || (ceremonyNext.current && showInfo.phase === 'ceremony');
  /** read by the cycle: its hold (the map) or its turns (the globe) count once the ceremony has ended */
  const ceremonyOn = useRef(false);
  ceremonyOn.current = ceremonyRunning;
  // the QR panel and a phone's join button wait for the end of the ceremonial opening: hidden in the waiting picture
  // and during the ceremony, back with the guests' finale (no obstacle for cards meanwhile)
  const joinHidden = dark || ceremonyRunning;
  const joinAway = useRef(false);
  joinAway.current = joinHidden;
  // no scene until the phase is known; the waiting picture and the ceremony after it run on the flat map unless ?view
  // keeps one view (a page that opens in the waiting picture starts on the whole world right away, wide)
  const view = wallView({ known: showInfo.known, waiting, fixed: queryView, cycle: cycleView });
  const { ref, scene } = useGlobeScene({ view, wide: waiting });
  useEffect(() => { setGuestScene(showInfo.known && !dark && !ceremonyRunning ? scene : null); }, [scene, showInfo.known, dark, ceremonyRunning]);
  /** the cycle has changed the scene: the next openings start after the cross-fade */
  const switched = useRef(false);
  const [switching, setSwitching] = useState(false);
  // the nav switches cycle → map only → globe only → cycle
  const nextMode = (() => {
    const q = new URLSearchParams(location.search);
    if (queryView === null) q.set('view', '2d'); else if (queryView === '2d') q.set('view', '3d'); else q.delete('view');
    const s = q.toString();
    return { href: location.pathname + (s ? `?${s}` : ''), label: queryView === null ? '2D' : queryView === '2d' ? '3D' : '2D ↔ 3D' };
  })();
  const titleRef = useRef<HTMLElement>(null);
  const { data, error } = useGlobeData();
  const [visible, setVisible] = useState<GlobePlace[]>([]);
  const mode = guests.event?.displayScene ?? 'cooperation';
  // the guests' photos and the place cards take turns in front (photos first)
  const stage = useRef<Stage>({ photo: false, card: false, archive: false }).current;
  const photos = queryParam('photos') !== '0';
  // archive photos: loaded before the opening, which holds at their years (read through latest(), not a dependency:
  // a new list must never restart a running opening, it counts from the next one)
  const archiveOn = queryParam('archive') !== '0';
  const archive = useArchive(slug, archiveOn);
  // the photos the running opening planned its holds for: ArchiveMoments plays exactly these (also on a replay)
  const openingArchive = useRef<readonly ReadyArchivePhoto[]>([]);
  const reloadArchive = useRef(archive.reload);
  reloadArchive.current = archive.reload;
  const latestArchive = archive.latest; // stable: the list as last published, also before its render

  // the ceremony's sound (the screen /stena, or ?zvuk=1): loaded during the waiting picture; `ceremony` is set while the
  // narrated opening runs (the clips that decoded, planned into its timing), `played` keeps every clip to once per ceremony
  const sound = wantsSound(pageOf(location.pathname));
  const audio = useRef<ShowAudio | null>(null);
  const manifest = useRef<ShowManifest | null>(null);
  const [audioRunning, setAudioRunning] = useState(false);
  const [audioFiles, setAudioFiles] = useState<SoundFiles>('loading');
  /** resolves when the manifest has been fetched and every clip has decoded or failed */
  const audioLoaded = useRef<Promise<void> | null>(null);
  /** m: the clips that had decoded when the ceremony was planned (its timing; milestone and photo sentences speak only
   *  these, a clip that decoded later stays silent so it cannot overlap the next sentence); all: every clip of the
   *  manifest (the intro waits for its own length, voiceWait caps by the longest sentence) */
  const ceremony = useRef<{ audio: ShowAudio; m: ShowManifest; all: ShowManifest } | null>(null);
  /** the running opening has called setCooperation (the cycle counts from then) */
  const begun = useRef(false);
  const played = useRef(new Set<string>());
  // read by the opening when it starts (a later change of phase, e.g. to closed, must not restart it)
  const phase = useRef(showInfo.phase);
  phase.current = showInfo.phase;
  /** a photo's slot in the running opening (as its holds were planned): undefined = ARCHIVE.photoSeconds */
  const openingSlot = useRef<((p: ReadyArchivePhoto) => number) | undefined>(undefined);
  /** speaks a clip of the running ceremony unless it has been spoken; returns its seconds (0: not spoken now) */
  const sayOnce = useCallback((key: string, clip: ShowClip | null): number => {
    const c = ceremony.current;
    if (!c || !clip || played.current.has(key)) return 0;
    const seconds = c.audio.say(clip);
    if (seconds > 0) played.current.add(key);
    return seconds;
  }, []);
  const archiveSlot = useCallback((p: ReadyArchivePhoto) => openingSlot.current?.(p) ?? ARCHIVE.photoSeconds, []);
  /** a photo's postcard starts to fly in: its sentence starts with it (photoSlotSeconds plans the slot so) */
  const archiveEnter = useCallback((p: ReadyArchivePhoto) => {
    const c = ceremony.current;
    if (c) sayOnce(`photo:${p.id}`, sentenceFor(c.m, p));
  }, [sayOnce]);

  // the opening runs through the years; a milestone stays readable for a few seconds after its year
  const [year, setYear] = useState<{ year: number; milestone: string | null } | null>(null);
  const shownYear = useRef<{ year: number; milestone: string | null }>({ year: 0, milestone: null });
  const milestoneTimer = useRef(0);
  const onYear = useCallback((y: number | null, milestone: string | null) => {
    if (y === null) { setYear(null); return; }
    if (milestone) {
      const c = ceremony.current;
      if (c) sayOnce(`milestone:${y}`, milestoneSentence(c.m, y));
      clearTimeout(milestoneTimer.current);
      milestoneTimer.current = window.setTimeout(() => setYear(v => v && { ...v, milestone: null }), 3200);
    }
    // the milestone keeps its own year in front, because the counter runs on while it is shown
    setYear(v => ({ year: y, milestone: milestone ? `${y} · ${milestone}` : v?.milestone ?? null }));
  }, [sayOnce]);
  useEffect(() => () => clearTimeout(milestoneTimer.current), []);
  if (year) shownYear.current = year; // keeps the last year on screen while it fades out
  // after the fade the year leaves the layout, so the counters (and the cards' free space) are as before
  const [yearShown, setYearShown] = useState(false);
  useEffect(() => {
    if (year) { setYearShown(true); return; }
    const timer = window.setTimeout(() => setYearShown(false), 900);
    return () => clearTimeout(timer);
  }, [year]);

  // the waiting picture: nothing lit or counted (also when the admin prepares it again after a start); the next
  // opening is the ceremony on the flat map (?view=3d: the globe), with no cross-fade delay, and the cycle goes on
  // from the map
  useEffect(() => {
    if (!waiting) return;
    switched.current = false;
    setCycleView('2d');
    // back to waiting („Vrátiť do dňa plesu"): silence, and the next start speaks everything again
    audio.current?.stop();
    ceremony.current = null;
    played.current.clear();
    ceremonyNext.current = true;
    void reloadArchive.current(); // decodes the photos uploaded before the waiting; the start reloads once more
  }, [waiting]);
  useEffect(() => {
    // after the guests are taken from the scene, so an answer still on its way draws nothing over the clean map
    if (!waiting || !scene || guestScene) return;
    scene.onCoopChange = setVisible;
    scene.onYear = onYear;
    scene.setCooperation([]);
    scene.setGuests([]);
  }, [waiting, scene, guestScene, onYear]);
  // the waiting picture shows the whole world on the flat map (the globe turns); at the ceremony's start both go to
  // Košice (faceStart: the map zooms in, the globe turns) and keep still there until its reveal moves them
  useEffect(() => { scene?.setWaiting(waiting); }, [scene, waiting]);

  // ?zvuk=1: the audio is decoded during the waiting picture (once per page), so the start loads nothing
  useEffect(() => {
    if (!sound || !waiting || audio.current) return;
    const a = new ShowAudio();
    audio.current = a;
    a.onState = () => setAudioRunning(a.unlocked());
    setAudioRunning(a.unlocked());
    audioLoaded.current = fetch(`${AUDIO_BASE}manifest.json`, { cache: 'no-cache' })
      .then(r => (r.ok ? r.json() : null))
      .then(async json => {
        const m = parseManifest(json);
        if (audio.current !== a) return;
        if (!m) { setAudioFiles('failed'); return; }
        manifest.current = m;
        await a.load(AUDIO_BASE, m);
        if (audio.current === a) setAudioFiles(a.clips() > 0 ? 'ready' : 'failed');
      })
      .catch(() => { if (audio.current === a) setAudioFiles('failed'); }); // no manifest: the ceremony runs silent
  }, [sound, waiting]);
  useEffect(() => () => { audio.current?.close(); audio.current = null; }, []);
  // Chrome without the autoplay flag: a click or key on the wall during the waiting picture unlocks the sound
  useEffect(() => {
    if (!sound || !waiting) return;
    const unlock = () => audio.current?.unlock();
    addEventListener('pointerdown', unlock);
    addEventListener('keydown', unlock);
    return () => { removeEventListener('pointerdown', unlock); removeEventListener('keydown', unlock); };
  }, [sound, waiting]);

  useEffect(() => {
    if (!scene || !data || !archive.settled || !showInfo.known || waiting) return;
    scene.onCoopChange = setVisible;
    scene.onYear = onYear;
    const isCeremony = ceremonyNext.current && phase.current === 'ceremony';
    ceremonyNext.current = false;
    let cancelled = false;
    const timers = new Set<number>();
    const sleep = (ms: number) => new Promise<void>(resolve => {
      const id = window.setTimeout(() => { timers.delete(id); resolve(); }, ms);
      timers.add(id);
    });

    /** m: the ceremony's decoded clips (its timing), null for a silent opening with the normal timing */
    const begin = (m: ShowManifest | null) => {
      openingArchive.current = latestArchive();
      openingSlot.current = m ? p => photoSlotSeconds(sentenceFor(m, p)) : undefined;
      scene.setYearHolds(holdsOf(openingArchive.current, openingSlot.current));
      scene.setYearMinimum(m ? sentenceMinimum(m) : NO_MINIMUM);
      // after a change of scene the opening waits for the cross-fade, and the flat map first flies in to Košice
      const flat = scene instanceof MapScene;
      scene.setCooperation(data.places, switched.current ? { reveal: true, delay: flat ? 4 : 2.4, zoomIn: flat } : { reveal: true });
      begun.current = true;
      setHolding(false); // outside the ceremony the guests come to the scene now: their finale follows the last landing
    };

    if (!isCeremony) {
      ceremony.current = null; // only the ceremonial opening speaks
      begin(null);
      return () => { cancelled = true; };
    }

    // the ceremonial opening: the flat map zooms in to Košice (the globe turns to it) during the music's opening, the QR
    // panel and the guests stay away until it has ended. With sound the clips that decoded set its timing (a year waits
    // for its sentence, a photo stays up for its sentence); without (no ?zvuk=1, audio still locked, nothing loaded) it
    // keeps the normal timing (its timeline starts at once: the map's zoom flies on into it).
    scene.faceStart();
    setCeremonyStep('running');
    const a = sound && audio.current?.unlocked() ? audio.current : null;
    const loaded = a ? audioLoaded.current : null;
    let musicOn = false;
    if (a && loaded) { begun.current = false; setHolding(true); }
    (async () => {
      let m: ShowManifest | null = null;
      if (a && loaded) {
        // the waiting may have lasted a while: the ceremony takes the archive as it is at the start (photos whose
        // image has not decoded within the wait below are left out, as at any opening)
        const fresh = reloadArchive.current();
        // still decoding: wait a moment (whatever is ready then sets the timing and the sentences; late music still starts)
        await Promise.race([Promise.all([loaded, fresh]), sleep(SOUND_WAIT_MS)]);
        if (cancelled) return;
        m = manifest.current ? keepClips(manifest.current, f => a.decoded(f)) : null;
      }
      ceremony.current = a && m && manifest.current ? { audio: a, m, all: manifest.current } : null;
      if (a && m) {
        a.startMusic();
        musicOn = true;
        if (m.music.length) await sleep(MUSIC_INTRO_MS); // the music opens …
        if (cancelled) return;
        // … a few words about TUKE (also when the intro decoded only during the music's opening: it waits for its
        // own length), then the years
        const intro = sayOnce('intro', manifest.current?.intro ?? null);
        if (intro > 0) await sleep((intro + SENTENCE_PAD) * 1000);
        if (cancelled) return;
      }
      begin(m);
      if (a && m) {
        while (!cancelled && scene.revealing()) await sleep(250);
        a.giveUpMusic(); // late music no longer starts after the reveal
      }
      // the ceremony has ended when its timeline is through (the last year's archive photos too), the sentence
      // speaking then has finished and a short tail has passed
      while (!cancelled && !scene.timelineDone()) await sleep(250);
      // the sentence's time left is read once and capped (voiceWait): the audio clock stops with the context
      const voice = voiceWait(a?.speakingFor() ?? 0, ceremony.current?.all ?? null);
      if (voice > 0) await sleep(voice * 1000 + 50);
      if (cancelled) return;
      await sleep(CEREMONY_TAIL * 1000);
      if (cancelled) return;
      // the guests' lights fly in as its finale (they reach the scene with the summary, a moment later) while the QR
      // panel and the guests' counter come back; the music plays on under them and fades once they have landed, and as
      // late when nobody flies in (finaleSeconds: the music was fitted to fade there, after its final chord)
      scene.armGuestFinale();
      setCeremonyStep('guests');
      for (let waited = 0; !cancelled && scene.guestFinaleArmed() && waited < GUESTS_WAIT_MS; waited += 100) await sleep(100);
      const finale = finaleSeconds(scene.guestFinaleArmed() ? 0 : scene.guestCount(), Boolean(a && m), GUEST_FINALE_SECONDS);
      if (!cancelled && finale > 0) await sleep(finale * 1000);
      if (cancelled) return;
      afterCeremony.current = true;
      setCeremonyStep('none'); // the evening as usual (guests' photos too)
      if (!a || !m) return;
      a.fadeOut(MUSIC_FADE_S);
      await sleep(MUSIC_FADE_S * 1000);
      if (!cancelled && ceremony.current?.audio === a) ceremony.current = null;
    })();
    return () => {
      cancelled = true;
      for (const id of timers) clearTimeout(id);
      setHolding(false);
      setCeremonyStep('none'); // e.g. „Vrátiť do dňa plesu": back to the waiting picture (which keeps the QR panel away)
      // the opening was replaced (or the waiting picture is back): no sound runs on into the next one
      if (a && musicOn) a.fadeOut(1);
      if (a && ceremony.current?.audio === a) ceremony.current = null;
    };
  }, [scene, data, onYear, sayOnce, archive.settled, showInfo.known, waiting, sound, latestArchive]);

  // the cycle: opening, hold (the map: a while; the globe: a few turns), the lights go out, the other view
  useEffect(() => {
    // the opening waits for the archive (at most ARCHIVE.firstWaitMs): the cycle starts with it, not before
    if (queryView || !scene || !data || !archive.settled || !showInfo.known || waiting) return;
    // right after the view changed the old scene is still the current one: wait for the new one
    if (view === '3d' ? !(scene instanceof GlobeScene) : !(scene instanceof MapScene)) return;
    const timing = cycleTiming();
    let cancelled = false;
    const timers = new Set<number>();
    const sleep = (ms: number) => new Promise<void>(resolve => {
      const id = window.setTimeout(() => { timers.delete(id); resolve(); }, ms);
      timers.add(id);
    });
    const until = async (done: () => boolean) => { while (!cancelled && !done()) await sleep(1000); };
    (async () => {
      // a ceremony waiting for its sound has not begun yet (its map still shows only Košice); the hold (the map) or
      // the turns (the globe) count once the ceremony has ended (its guests' finale flies as they begin, as after any
      // opening)
      await until(() => begun.current && !scene.revealing() && !ceremonyOn.current);
      if (scene instanceof GlobeScene) {
        scene.resetTurns();
        await until(() => scene.turns() >= timing.turns);
      } else {
        await sleep(timing.holdMs);
      }
      if (cancelled) return;
      void reloadArchive.current(); // the next opening (in the other view) gets the current archive
      await sleep(scene.fadeOut(timing.fadeS) * 1000 + 1500);
      if (cancelled) return;
      if (scene instanceof GlobeScene) {
        scene.turnTo(ORIGIN.lat, ORIGIN.lon, 2500);
        await sleep(2700);
      }
      if (cancelled) return;
      setSwitching(true); // the QR panel fades out before it changes its place
      await sleep(700);
      if (cancelled) return;
      switched.current = true;
      setCycleView(v => (v === '2d' ? '3d' : '2d'));
    })();
    return () => { cancelled = true; for (const id of timers) clearTimeout(id); };
  }, [queryView, scene, data, view, archive.settled, showInfo.known, waiting]);

  useEffect(() => {
    if (!switching) return;
    const id = window.setTimeout(() => setSwitching(false), CROSSFADE_MS);
    return () => clearTimeout(id);
  }, [switching, view]);

  useEffect(() => { scene?.setMode(mode); }, [scene, mode]);

  useEffect(() => {
    if (!scene || !titleRef.current) return;
    // on a phone the counters span the screen under the globe: the globe ends above them
    const bottom = () => {
      const stats = document.querySelector('.wall-stats')?.getBoundingClientRect();
      return stats && stats.width > innerWidth * 0.5 ? stats.top - 14 : null;
    };
    scene.attachTitle(titleRef.current, { bottomGap: kiosk ? 20 : 28, bottom });
  }, [scene, kiosk]);

  // replay the reveal with R (handy when rehearsing on the venue screen)
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key.toLowerCase() === 'r') scene?.replay(); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [scene]);

  // kiosk: keep the screen awake and hide the cursor when idle
  useKiosk(kiosk);

  // the title text while it is visible (the text itself: the header box spans the whole width)
  const titleBoxes = useCallback((): Box[] => {
    const title = titleRef.current;
    if (!title || Number(getComputedStyle(title).opacity) <= 0.2) return [];
    return [...title.children].map(line => {
      const range = document.createRange();
      range.selectNodeContents(line);
      return range.getBoundingClientRect();
    });
  }, []);

  // what the cards keep clear of: the title text while it is visible, the counters, the QR code (not while the
  // ceremonial opening keeps it away) and the buttons
  const obstacles = useCallback(
    (): Box[] => [...titleBoxes(), ...boxesOf(['.wall-stats', ...(joinAway.current ? [] : ['.wall-join']), '.wall-nav', '.feedback-open'])],
    [titleBoxes],
  );

  // 2D: how much room the top right corner has depends on the screen (the LED wall's resolution is not known yet), so
  // once the light has spread the QR panel shrinks until no lit place, the title or a button lies under it
  const joinRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (view !== '2d' || !(scene instanceof MapScene)) return;
    const fit = () => {
      const el = joinRef.current;
      if (!el || !el.offsetWidth || scene.revealing()) return;
      const box = el.getBoundingClientRect(); // its top right corner stays put at any scale (transform-origin)
      const w = el.offsetWidth, h = el.offsetHeight; // unscaled size
      const lit = [...scene.visibleCoop(), ...scene.guestPlaces()].map(p => scene.screenPoint(p.lat, p.lon)).filter(p => p.facing > 0);
      const others = [...titleBoxes(), ...boxesOf(['.wall-nav', '.feedback-open'])];
      let scale = JOIN_MIN_SCALE;
      for (let s = 1; s >= JOIN_MIN_SCALE - 1e-6; s = Math.round((s - 0.05) * 100) / 100) {
        const r = { left: box.right - w * s - JOIN_PAD, right: box.right + JOIN_PAD, top: box.top - JOIN_PAD, bottom: box.top + h * s + JOIN_PAD };
        if (lit.some(p => p.x > r.left && p.x < r.right && p.y > r.top && p.y < r.bottom)) continue;
        if (others.some(b => b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top)) continue;
        scale = s;
        break;
      }
      if (el.style.getPropertyValue('--join-scale') !== String(scale)) el.style.setProperty('--join-scale', String(scale));
    };
    fit();
    const timer = window.setInterval(fit, 2000); // guests add lights and names; after the opening the map settles
    addEventListener('resize', fit);
    return () => { clearInterval(timer); removeEventListener('resize', fit); };
  }, [view, scene, titleBoxes]);

  const counts = useMemo(() => ({
    countries: new Set(visible.map(p => p.countryCode)).size,
    places: visible.length,
    institutions: visible.reduce((s, p) => s + p.institutions, 0),
  }), [visible]);

  // the QR leads to the form of this wall's venue, so the lights land in its database (the slash saves the web
  // server's redirect to the route's folder; without an access code the QR is the TUKE emblem, see QrCode)
  const joinUrl = `${location.origin}${venue.prefix}/zapoj-sa/${code ? `?k=${encodeURIComponent(code)}` : ''}`;
  const hint = soundHint({ running: audioRunning, files: audioFiles });
  const collecting = guests.available && (guests.event?.status === 'open' || guests.event?.status === 'live');

  // a phone shows the wall without the QR panel: a button leads to the form (the links stay hidden in kiosk mode)
  const phoneJoin = kiosk && collecting;

  return (
    <div className={`wall mode-${mode} view-${view ?? 'none'}${kiosk ? ' kiosk' : ''}${phoneJoin ? ' joinable' : ''}${switching ? ' switching' : ''}${dark ? ' waiting' : ''}${ceremonyRunning ? ' ceremony' : ''}`}>
      <div className="stage-light" />
      <Starfield />
      <div className="globe-host" ref={ref} />
      {!kiosk && <GlobeTooltip scene={scene} host={ref.current} />}
      {!dark && !ceremonyRunning && <PlaceSpotlight scene={scene} obstacles={obstacles} stage={stage} />}
      {archiveOn && !dark && (
        <ArchiveMoments scene={scene} photos={openingArchive} stage={stage} obstacles={obstacles} slotOf={archiveSlot} onEnter={archiveEnter} />
      )}
      {/* the guests' photos come after the ceremonial opening and its guests' finale */}
      {photos && !dark && !ceremonyRunning && ceremonyStep === 'none' && (
        <PhotoMoments scene={scene} slug={slug} feed={guests.photos} stage={stage} obstacles={obstacles} venue={venue}
          freshSince={afterCeremony.current ? 0 : undefined} />
      )}

      <header className="wall-title title-block" ref={titleRef}>
        <small>TECHNICKÁ UNIVERZITA V KOŠICIACH</small>
        <h1>Rozsvieťme mapu sveta</h1>
      </header>

      <section className="wall-stats" aria-label="Počty">
        {yearShown && (
          <div className={`wall-year${year ? ' on' : ''}`} aria-hidden={!year}>
            <b>{shownYear.current.year || ''}</b>
            <span key={shownYear.current.milestone ?? ''}>{shownYear.current.milestone ?? ''}</span>
          </div>
        )}
        {/* the guests' counter waits (hidden, in its place) until the ceremonial opening has ended */}
        {mode === 'live' ? (
          <>
            <Stat value={guests.totals.pins} labels={LABELS.guests} warm guest />
            <Stat value={guests.totals.places} labels={LABELS.places} />
            <Stat value={guests.totals.countries} labels={LABELS.countries} />
          </>
        ) : (
          <>
            <Stat value={counts.countries} labels={LABELS.countries} />
            <Stat value={counts.places} labels={LABELS.places} />
            <Stat value={counts.institutions} labels={LABELS.institutions} />
            {(guests.totals.pins > 0 || ceremonyRunning) && <Stat value={guests.totals.pins} labels={LABELS.guests} warm small guest />}
          </>
        )}
      </section>

      {collecting && (
        <aside className="wall-join" ref={joinRef} aria-hidden={joinHidden || undefined}>
          <QrCode value={joinUrl} size={kiosk ? 150 : 112} plain={queryParam('qr') === 'plain'} />
          <div>
            <b>Pridaj svoje svetlo</b>
            <span>Naskenuj kód a označ, kde všade si bol/a.</span>
            {guests.recent.length > 0 && !dark && (
              <ul className="wall-recent" aria-live="polite">
                {guests.recent.slice(0, 3).map(p => <li key={p.id}>{p.name}</li>)}
              </ul>
            )}
          </div>
        </aside>
      )}

      {phoneJoin && (
        <Link
          className="button wall-join-phone" href={`/zapoj-sa${code ? `?k=${encodeURIComponent(code)}` : ''}`}
          aria-hidden={joinHidden || undefined} tabIndex={joinHidden ? -1 : undefined}
        >Pridaj svoje svetlo</Link>
      )}

      {!kiosk && (
        <nav className="wall-nav">
          <Link className="chip" href="/mapa">Preskúmať mapu</Link>
          <Link className="chip" href="/zapoj-sa">Zapoj sa</Link>
          <Link className="chip" href="/o-projekte">O projekte</Link>
          <a className="chip wall-view" href={nextMode.href} title="Prepnúť: striedanie mapy a zemegule → len mapa → len zemeguľa">{nextMode.label}</a>
          <button type="button" className="chip wall-replay" aria-label="Znova" onClick={() => scene?.replay()}>↻ <span>Znova (R)</span></button>
        </nav>
      )}
      {sound && waiting && hint && <p className="wall-sound-hint">{hint}</p>}
      {error && !data && <p className="wall-error error">{error}</p>}
    </div>
  );
}

/**
 * labels(n): the label for the number on screen (short: on a phone, where the counters share one row); guest: the
 * guests' lights (hidden while the ceremonial opening runs)
 */
function Stat({ value, labels, warm, small, guest }: {
  value: number; labels: (n: number) => { label: string; short?: string }; warm?: boolean; small?: boolean; guest?: boolean;
}) {
  // the labels follow the number on screen, not the target the counter runs to, so "3 krajiny" never reads "3 krajín";
  // they are written like the number (no re-render per frame), also when a span attaches after the first number
  const shown = useRef(value);
  const long = useRef<HTMLSpanElement | null>(null);
  const brief = useRef<HTMLSpanElement | null>(null);
  const apply = useCallback(() => {
    const { label, short = label } = labels(shown.current);
    if (long.current && long.current.textContent !== label) long.current.textContent = label;
    if (brief.current && brief.current.textContent !== short) brief.current.textContent = short;
  }, [labels]);
  const show = useCallback((n: number) => { shown.current = n; apply(); }, [apply]);
  return (
    <div className={`stat${warm ? ' warm' : ''}${small ? ' small' : ''}${guest ? ' guest' : ''}`}>
      <CountUp value={value} onShow={show} />
      <span className="stat-long" ref={el => { long.current = el; apply(); }} />
      <span className="stat-short" ref={el => { brief.current = el; apply(); }} />
    </div>
  );
}
