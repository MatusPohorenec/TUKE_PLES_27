/**
 * The sound of the ceremonial opening (only with ?zvuk=1): one AudioContext, every clip of the manifest fetched and
 * decoded in advance (during the waiting picture), so nothing is loaded while the opening runs. A file that is missing
 * or does not decode is left out (decoded() says null), and the opening plans its timing without it.
 *
 * The graph: music tracks → their own gain (crossfade) → duck (lowered while a sentence is spoken) → fade (the end
 * of the music) → master; sentences → master. Chrome keeps the context suspended until a gesture on the page, unless
 * the playback PC starts it with --autoplay-policy=no-user-gesture-required: unlock() resumes it from a click or key.
 */
import { MAX_TRACKS, type ShowClip, type ShowManifest } from './show.ts';

/** Music level while a sentence is spoken, and how fast it goes down and back up (s). */
const DUCK = 0.35;
const DUCK_DOWN = 0.3;
const DUCK_UP = 0.8;
/** Seconds the second track crossfades in before the first one ends. */
const CROSSFADE = 3;
/** Seconds a late music start fades in. */
const LATE_FADE_IN = 1;

export class ShowAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private duck: GainNode | null = null;
  private fade: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private music: string[] = [];
  private sources = new Set<AudioBufferSourceNode>();
  private musicSources = new Set<AudioBufferSourceNode>();
  /** resolves when every music file has decoded or failed */
  private musicSettled: Promise<void> | null = null;
  /** startMusic() came before the music had decoded: it starts (faded in) when it has, unless given up meanwhile */
  private musicPending = false;
  /** when the last sentence ends (context time) */
  private voiceUntil = 0;
  /** called when the context starts or stops running (the unlock hint follows it) */
  onState?: () => void;

  constructor() {
    try {
      const ctx = new AudioContext();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.connect(ctx.destination);
      this.fade = ctx.createGain();
      this.fade.connect(this.master);
      this.duck = ctx.createGain();
      this.duck.connect(this.fade);
      ctx.onstatechange = () => this.onState?.();
    } catch {
      this.ctx = null; // no Web Audio: the opening runs silent
    }
  }

  /** Fetches and decodes every clip of the manifest (base: the folder of its files, ending in a slash). */
  async load(base: string, m: ShowManifest): Promise<void> {
    const ctx = this.ctx;
    if (!ctx) return;
    this.music = m.music.map(c => c.file);
    const files = new Set([
      ...this.music, ...(m.intro ? [m.intro.file] : []), ...Object.values(m.milestones).map(c => c.file), ...Object.values(m.photos).map(c => c.file),
    ]);
    const loads = new Map([...files].map(file => [file, (async () => {
      if (this.buffers.has(file)) return;
      try {
        // the file names stay when the clips are generated again: IIS revalidates (304) instead of a stale cached clip
        const res = await fetch(base + file, { cache: 'no-cache' });
        if (!res.ok) return;
        const buf = await ctx.decodeAudioData(await res.arrayBuffer());
        if (buf.duration > 0) this.buffers.set(file, buf);
      } catch {
        // missing or undecodable: left out, its year or photo keeps the silent timing
      }
    })()]));
    this.musicSettled = Promise.all(this.music.map(f => loads.get(f))).then(() => {
      if (this.musicPending) this.playMusic(LATE_FADE_IN);
    });
    await Promise.all(loads.values());
  }

  /** How many clips decoded. */
  clips(): number { return this.buffers.size; }

  /** Seconds of a decoded clip, null if it did not load. */
  decoded(file: string): number | null { return this.buffers.get(file)?.duration ?? null; }

  unlocked(): boolean { return this.ctx?.state === 'running'; }

  /** From a click or key on the page: lets the context play. */
  unlock(): void {
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  /**
   * The music from its start: the first track, the second (if any) crossfading in before the first ends. If the
   * music is still decoding, it starts when it has (faded in), until giveUpMusic(), fadeOut() or stop().
   */
  startMusic(): void {
    if (!this.ctx || !this.unlocked()) return;
    if (this.music.some(f => this.buffers.has(f))) { this.playMusic(0); return; }
    this.musicPending = this.musicSettled !== null; // nothing decoded yet: maybe later
  }

  /** A music still decoding no longer starts (the opening has gone past the point where it fits). */
  giveUpMusic(): void { this.musicPending = false; }

  private playMusic(fadeIn: number): void {
    this.musicPending = false;
    const { ctx, duck, fade } = this;
    if (!ctx || !duck || !fade || !this.unlocked()) return;
    this.stopMusic();
    const now = ctx.currentTime;
    fade.gain.cancelScheduledValues(now);
    fade.gain.setValueAtTime(1, now);
    const tracks = this.music.flatMap(f => this.buffers.get(f) ?? []).slice(0, MAX_TRACKS);
    if (!tracks.length) return;
    // the crossfade between track i and i + 1
    const xf = tracks.slice(1).map((next, i) => Math.min(CROSSFADE, tracks[i]!.duration / 2, next.duration / 2));
    let at = now + 0.05;
    tracks.forEach((buf, i) => {
      const gain = ctx.createGain();
      gain.connect(duck);
      if (i > 0 || fadeIn > 0) {
        gain.gain.setValueAtTime(0, at);
        gain.gain.linearRampToValueAtTime(1, at + (i > 0 ? xf[i - 1]! : fadeIn));
      }
      const out = xf[i] ?? 0;
      if (out) {
        const end = at + buf.duration;
        gain.gain.setValueAtTime(1, end - out);
        gain.gain.linearRampToValueAtTime(0, end);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(gain);
      this.track(src, true);
      src.start(at);
      at += buf.duration - out;
    });
  }

  /**
   * Speaks a clip now, the music lowered meanwhile. Returns its seconds, 0 if it cannot play (not loaded, locked).
   */
  say(clip: ShowClip): number {
    const { ctx, master, duck } = this;
    const buf = this.buffers.get(clip.file);
    if (!ctx || !master || !duck || !buf || !this.unlocked()) return 0;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(master);
    this.track(src, false);
    src.start(now);
    this.voiceUntil = Math.max(this.voiceUntil, now + buf.duration);
    const g = duck.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(DUCK, now + DUCK_DOWN);
    g.setValueAtTime(DUCK, Math.max(now + DUCK_DOWN, this.voiceUntil));
    g.linearRampToValueAtTime(1, Math.max(now + DUCK_DOWN, this.voiceUntil) + DUCK_UP);
    return buf.duration;
  }

  /** Seconds until the sentence speaking now has finished, 0 when none is. */
  speakingFor(): number {
    return this.ctx ? Math.max(0, this.voiceUntil - this.ctx.currentTime) : 0;
  }

  /** The music fades out over `seconds` and stops (a sentence still speaking finishes). */
  fadeOut(seconds: number): void {
    this.musicPending = false;
    const { ctx, fade } = this;
    if (!ctx || !fade) return;
    const now = ctx.currentTime;
    fade.gain.cancelScheduledValues(now);
    fade.gain.setValueAtTime(fade.gain.value, now);
    fade.gain.linearRampToValueAtTime(0, now + seconds);
    for (const src of this.musicSources) {
      try { src.stop(now + seconds + 0.1); } catch { /* not started */ }
    }
  }

  /** Silence at once; the levels are back to normal for the next ceremony („Vrátiť do dňa plesu"). */
  stop(): void {
    this.musicPending = false;
    for (const src of this.sources) {
      try { src.stop(); } catch { /* not started */ }
    }
    this.sources.clear();
    this.musicSources.clear();
    this.voiceUntil = 0;
    const now = this.ctx?.currentTime ?? 0;
    for (const node of [this.duck, this.fade]) {
      node?.gain.cancelScheduledValues(now);
      node?.gain.setValueAtTime(1, now);
    }
  }

  /** Closes the context (the page leaves). */
  close(): void {
    this.stop();
    this.ctx?.close().catch(() => {});
    this.ctx = null;
  }

  private stopMusic(): void {
    for (const src of this.musicSources) {
      try { src.stop(); } catch { /* not started */ }
      this.sources.delete(src);
    }
    this.musicSources.clear();
  }

  private track(src: AudioBufferSourceNode, music: boolean): void {
    this.sources.add(src);
    if (music) this.musicSources.add(src);
    src.onended = () => { this.sources.delete(src); this.musicSources.delete(src); };
  }
}
