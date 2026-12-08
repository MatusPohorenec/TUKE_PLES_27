#!/usr/bin/env node
/**
 * Narration and music of the ball wall's ceremonial opening, generated with ElevenLabs from data/otvaranie-texty.json.
 *
 *   node tools/otvaranie-audio.mjs voices                 Slovak-capable voices of the shared library (no credits)
 *   node tools/otvaranie-audio.mjs samples [--voices a,b,c] [--years 1952,2027]
 *                                                         3 voices × the milestone sentences → .data/otvaranie-ukazky/
 *   node tools/otvaranie-audio.mjs build [--voice <id>] [--music <file>[,<file>]] [--force]
 *                                                         one MP3 per sentence + manifest.json in
 *                                                         apps/web/public/audio/otvaranie/ (music optional)
 *   node tools/otvaranie-audio.mjs length [--archive <url|file>]
 *                                                         the ceremony's expected length in seconds (timeline.ts with
 *                                                         the real dataset, the archive photos and the sentences)
 *   node tools/otvaranie-audio.mjs music --seconds <n> [--variants 3] [--model music_v1]
 *                                                         instrumental variants → .data/otvaranie-hudba/
 *
 * Order: samples → the user picks a voice (written into the texts file's voice.id) → build (sentences) → length →
 * music --seconds <length> → the user picks a track → build --music .data/otvaranie-hudba/<file>.mp3.
 *
 * The API key is ELEVENLABS_API_KEY in the repo's .env (or the environment). It is only ever sent in the xi-api-key
 * header to api.elevenlabs.io: never printed, logged or written anywhere.
 */
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TEXTS = join(ROOT, 'data', 'otvaranie-texty.json');
/** Which sentence was recorded from which text (committed, so both PCs skip unchanged sentences). */
const LOCK = join(ROOT, 'data', 'otvaranie-audio.lock.json');
const OUT = join(ROOT, 'apps', 'web', 'public', 'audio', 'otvaranie');
const SAMPLES = join(ROOT, '.data', 'otvaranie-ukazky');
const MUSIC_DIR = join(ROOT, '.data', 'otvaranie-hudba');
const API = 'https://api.elevenlabs.io';
const PROD_ARCHIVE = 'https://api.srdcom.tuke.sk/app.js/api/events/ples-2027/archive';

const SPEECH_LUFS = -16;
const MUSIC_LUFS = -20;
/** Eleven Music's longest track (ms); a longer ceremony gets two tracks that the player crossfades. */
const MUSIC_MAX_MS = 600_000;
/** Overlap of two music tracks (s), so the second can crossfade in before the first ends. */
const MUSIC_OVERLAP_S = 10;

// the wall's own timing around the timeline (apps/web/src/pages/Wall.tsx, apps/web/src/globe/core.ts)
const MUSIC_INTRO_S = 3; // Wall.tsx MUSIC_INTRO_MS
const MUSIC_FADE_S = 3; // Wall.tsx MUSIC_FADE_S
const REVEAL_DELAY_S = 0.8; // core.ts REVEAL_DELAY (the ceremony's opening is no change of scene)

// ---------------------------------------------------------------------------------------------------------------- cli

const [mode, ...rest] = process.argv.slice(2);
const opts = {};
for (let i = 0; i < rest.length; i++) {
  const a = rest[i];
  if (!a.startsWith('--')) fail(`unexpected argument ${a}`);
  const key = a.slice(2);
  const next = rest[i + 1];
  if (next === undefined || next.startsWith('--')) opts[key] = true;
  else { opts[key] = next; i++; }
}

function fail(message) {
  console.error(`otvaranie-audio: ${message}`);
  process.exit(1);
}

// ------------------------------------------------------------------------------------------------------------ helpers

const readJson = (file, fallback) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback);
const writeJson = (file, value) => writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
const sha256 = s => createHash('sha256').update(s).digest('hex');
const slug = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'hlas';
const round = (x, d = 3) => Math.round(x * 10 ** d) / 10 ** d;

/** The key from the environment or the repo's .env, read here only (never printed). */
function apiKey() {
  if (process.env.ELEVENLABS_API_KEY) return process.env.ELEVENLABS_API_KEY;
  const env = join(ROOT, '.env');
  if (existsSync(env)) {
    for (const line of readFileSync(env, 'utf8').split(/\r?\n/)) {
      const m = /^\s*(?:export\s+)?ELEVENLABS_API_KEY\s*=\s*(.*?)\s*$/.exec(line);
      if (!m) continue;
      const raw = m[1];
      const quoted = raw.length > 1 && (raw[0] === '"' || raw[0] === "'") && raw.endsWith(raw[0]);
      const value = quoted ? raw.slice(1, -1) : raw.replace(/\s+#.*$/, '');
      if (value) return value;
    }
  }
  fail('ELEVENLABS_API_KEY is missing: add it to the repo-root .env (git-ignored) or the environment.');
}

let key;
/** One ElevenLabs request. Errors show the status and the API's message, never the request headers. */
async function api(path, { method = 'GET', body, query, binary = false } = {}) {
  key ??= apiKey();
  const url = new URL(path, API);
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined) url.searchParams.set(k, String(v));
  const res = await fetch(url, {
    method,
    headers: { 'xi-api-key': key, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(`${method} ${url.pathname} → ${res.status} ${text.slice(0, 500)}`);
    err.status = res.status;
    err.body = text;
    throw err;
  }
  return binary ? Buffer.from(await res.arrayBuffer()) : res.json();
}

/** Characters used / allowed this period (null if the key may not read the subscription). */
async function credits() {
  try {
    const s = await api('/v1/user/subscription');
    return { used: s.character_count, limit: s.character_limit, tier: s.tier };
  } catch { return null; }
}

let ffmpegPath;
function ffmpeg() {
  if (ffmpegPath) return ffmpegPath;
  if (process.env.FFMPEG) return (ffmpegPath = process.env.FFMPEG);
  for (const py of ['python', 'python3', 'py']) {
    try {
      const p = execFileSync(py, ['-c', 'import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())'], { encoding: 'utf8' }).trim();
      if (p && existsSync(p)) return (ffmpegPath = p);
    } catch { /* next */ }
  }
  const sys = spawnSync('ffmpeg', ['-version']);
  if (sys.status === 0) return (ffmpegPath = 'ffmpeg');
  fail('ffmpeg not found: set FFMPEG, or pip install imageio-ffmpeg');
}

function runFfmpeg(args) {
  const r = spawnSync(ffmpeg(), ['-hide_banner', '-nostdin', ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${(r.stderr || '').split('\n').slice(-6).join('\n')}`);
  return r.stderr;
}

/** Decoded length of an audio file in seconds. */
function durationOf(file) {
  const log = runFfmpeg(['-i', file, '-f', 'null', '-']);
  const times = [...log.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)];
  const t = times.at(-1);
  if (!t) throw new Error(`no duration for ${file}`);
  return Number(t[1]) * 3600 + Number(t[2]) * 60 + Number(t[3]);
}

/** Two-pass EBU R128 loudness normalisation to an MP3 (speech mono, music stereo), 128 kbps, 44.1 kHz. */
function normalise(input, output, { lufs, mono }) {
  const filter = `loudnorm=I=${lufs}:TP=-1.5:LRA=11`;
  const log = runFfmpeg(['-i', input, '-af', `${filter}:print_format=json`, '-f', 'null', '-']);
  const json = JSON.parse(log.slice(log.lastIndexOf('{'), log.lastIndexOf('}') + 1));
  const second = `${filter}:measured_I=${json.input_i}:measured_TP=${json.input_tp}:measured_LRA=${json.input_lra}`
    + `:measured_thresh=${json.input_thresh}:offset=${json.target_offset}:linear=true`;
  runFfmpeg(['-y', '-i', input, '-af', second, '-ar', '44100', '-ac', mono ? '1' : '2', '-c:a', 'libmp3lame', '-b:a', '128k',
    '-map_metadata', '-1', '-id3v2_version', '0', output]);
}

const scratch = () => {
  const dir = join(tmpdir(), 'otvaranie-audio');
  mkdirSync(dir, { recursive: true });
  return dir;
};

function loadTexts() {
  const t = readJson(TEXTS, null);
  if (!t) fail(`${TEXTS} not found`);
  return t;
}

/** Every sentence of the texts file: key (m<year> / p-<id8>), the manifest's place and its text. */
function sentences(texts) {
  const list = [];
  for (const [year, text] of Object.entries(texts.milestones ?? {})) list.push({ kind: 'milestone', id: year, file: `m${year}.mp3`, text });
  for (const [id, p] of Object.entries(texts.photos ?? {})) list.push({ kind: 'photo', id, file: `p-${id.slice(0, 8)}.mp3`, text: p.text, caption: p.caption });
  const files = new Set();
  for (const s of list) {
    if (!s.text?.trim()) fail(`empty text for ${s.kind} ${s.id}`);
    if (files.has(s.file)) fail(`two sentences would share ${s.file}`);
    files.add(s.file);
  }
  return list;
}

// -------------------------------------------------------------------------------------------------------------- voices

/** A shared-library voice, flattened. */
const voiceInfo = v => ({
  id: v.voice_id,
  ownerId: v.public_owner_id,
  name: v.name,
  gender: v.gender ?? null,
  age: v.age ?? null,
  accent: v.accent ?? null,
  language: v.language ?? null,
  locale: v.locale ?? null,
  category: v.category ?? null,
  useCase: v.use_case ?? null,
  descriptive: v.descriptive ?? null,
  description: (v.description ?? '').trim(),
  usage: v.cloned_by_count ?? 0,
  verified: (v.verified_languages ?? []).filter(l => l.language === 'sk').map(l => l.model_id ?? null),
  preview: v.preview_url ?? null,
});

async function sharedSlovak() {
  const seen = new Map();
  for (let page = 0; page < 5; page++) {
    const r = await api('/v1/shared-voices', { query: { language: 'sk', page_size: 100, page } });
    for (const v of r.voices ?? []) if (!seen.has(v.voice_id)) seen.set(v.voice_id, voiceInfo(v));
    if (!r.has_more) break;
  }
  // the language filter also lists foreign voices that merely speak Slovak: keep native Slovak voices if there are
  // enough of them (a foreign native accent would carry into the narration)
  const all = [...seen.values()];
  const native = all.filter(v => v.language === 'sk' || /^sk/i.test(v.locale ?? ''));
  return native.length >= 3 && opts.all !== true ? native : all;
}

const GOOD = /narrat|warm|calm|deep|clear|smooth|professional|documentar|audiobook|elegan|confident|mature|soft|pleasant|rozpr|tepl|pokoj|hlbok|príjem|prijem|profesion|dokument|seri/i;
const BAD = /child|kid|young|teen|whisper|asmr|meditat|robot|cartoon|angry|funny|comic|anime|gaming|character|villain|news|energetic|excited|social media|tiktok|youtube/i;

/** A rough fit for a ceremonial, warm, clear narration (higher is better). */
function score(v) {
  const text = [v.description, v.descriptive, v.useCase, v.category, v.name].join(' ');
  let s = Math.log10(1 + v.usage) * 2;
  if (/narrat|informative|educational|audiobook|documentary|narrative_story/i.test(v.useCase ?? '')) s += 3;
  if (/conversational|characters|social_media|entertainment/i.test(v.useCase ?? '')) s -= 1;
  s += (text.match(new RegExp(GOOD, 'gi')) ?? []).length;
  if (BAD.test(text)) s -= 3;
  if (/slovak|sloven|bratisl|standard/i.test(`${v.accent} ${v.locale}`) || v.locale === 'sk-SK') s += 2;
  if (v.category === 'professional') s += 1;
  if (v.age === 'young') s -= 1;
  return s;
}

function pickThree(voices) {
  const ranked = voices.map(v => ({ ...v, score: round(score(v), 2) })).sort((a, b) => b.score - a.score);
  const female = ranked.find(v => v.gender === 'female');
  const male = ranked.find(v => v.gender === 'male');
  const chosen = [female, male].filter(Boolean);
  for (const v of ranked) if (chosen.length < 3 && !chosen.includes(v)) chosen.push(v);
  return { chosen, ranked };
}

async function cmdVoices() {
  const list = await sharedSlovak();
  const { ranked } = pickThree(list);
  console.log(`${ranked.length} Slovak voices in the shared library (best fit first):`);
  for (const v of ranked.slice(0, Number(opts.top ?? 25))) {
    console.log(`${String(v.score).padStart(6)}  ${v.id}  ${v.name} · ${v.gender ?? '?'} · ${v.age ?? '?'} · ${v.accent ?? '?'} · ${v.useCase ?? '?'} · used ${v.usage}`);
    if (v.description) console.log(`        ${v.description.slice(0, 160)}`);
  }
}

/** voice ids already usable on the account (own, added, premade) */
async function accountVoices() {
  const ids = new Set();
  let token;
  for (let i = 0; i < 20; i++) {
    const r = await api('/v2/voices', { query: { page_size: 100, next_page_token: token } });
    for (const v of r.voices ?? []) ids.add(v.voice_id);
    if (!r.has_more) break;
    token = r.next_page_token;
  }
  return ids;
}

/** Language of the narration: sent as language_code, so a non-Slovak library voice still pronounces Slovak. */
const languageOf = texts => texts.voice?.language ?? 'sk';
/** What a recorded sentence depends on (the lock's cache key). */
const sentenceHash = (texts, voiceId, text) =>
  sha256(`${voiceId}\n${texts.voice?.model ?? 'eleven_multilingual_v2'}\n${languageOf(texts)}\n${JSON.stringify(texts.voice?.settings ?? null)}\n${text}`);

/**
 * TTS with timestamps. Any voice id may be used (library voices work directly by their id); only if the API refuses
 * the voice and its owner is known is it added to the account once (that needs the key's voices_write permission).
 */
async function tts(voice, text, model, settings, language) {
  const call = id => api(`/v1/text-to-speech/${id}/with-timestamps`, {
    method: 'POST', query: { output_format: 'mp3_44100_128' },
    body: { text, model_id: model, ...(language ? { language_code: language } : {}), ...(settings ? { voice_settings: settings } : {}) },
  });
  let r;
  try {
    r = await call(voice.id);
  } catch (e) {
    if (!voice.ownerId || !(e.status === 400 || e.status === 404 || e.status === 422) || !/voice/i.test(e.body ?? '')) throw e;
    console.log(`  adding the shared voice ${voice.name} to the account`);
    const added = await api(`/v1/voices/add/${voice.ownerId}/${voice.id}`, { method: 'POST', body: { new_name: `${voice.name} (ples)` } });
    voice.id = added.voice_id;
    r = await call(voice.id);
  }
  const ends = r.alignment?.character_end_times_seconds ?? [];
  return { audio: Buffer.from(r.audio_base64, 'base64'), speechEnd: ends.length ? ends.at(-1) : null };
}

// ------------------------------------------------------------------------------------------------------------- samples

async function cmdSamples() {
  const texts = loadTexts();
  const model = texts.voice?.model ?? 'eleven_multilingual_v2';
  const years = String(opts.years ?? '1952,2027').split(',');
  for (const y of years) if (!texts.milestones?.[y]) fail(`no milestone sentence for ${y}`);
  const library = await sharedSlovak();
  let chosen;
  if (typeof opts.voices === 'string') {
    const own = await api('/v2/voices', { query: { page_size: 100 } }).then(r => r.voices ?? []);
    chosen = opts.voices.split(',').map(id => {
      const shared = library.find(v => v.id === id);
      if (shared) return shared;
      const o = own.find(v => v.voice_id === id);
      if (!o) {
        console.warn(`note: voice ${id} is neither a native Slovak library voice nor on the account; using it by its id`);
        return { id, ownerId: null, name: id, gender: null, accent: null, description: '' };
      }
      return { id, ownerId: null, name: o.name, gender: o.labels?.gender ?? null, accent: o.labels?.accent ?? null, description: o.description ?? '' };
    });
  } else {
    if (library.length < 3) fail(`only ${library.length} Slovak voices found in the shared library`);
    chosen = pickThree(library).chosen;
  }
  const before = await credits();
  const have = await accountVoices();
  mkdirSync(SAMPLES, { recursive: true });
  const listed = [];
  for (const [i, v] of chosen.entries()) {
    const voice = { ...v };
    if (have.has(voice.id)) voice.ownerId = null; // already on the account
    const files = [];
    for (const year of years) {
      const name = `${i + 1}-${slug(v.name)}-${year}.mp3`;
      console.log(`${name}: ${v.name} (${v.gender ?? '?'}, ${v.accent ?? '?'})`);
      const { audio, speechEnd } = await tts(voice, texts.milestones[year], model, undefined, languageOf(texts));
      const raw = join(scratch(), `raw-${name}`);
      writeFileSync(raw, audio);
      normalise(raw, join(SAMPLES, name), { lufs: SPEECH_LUFS, mono: true });
      rmSync(raw, { force: true });
      files.push({ file: name, year: Number(year), seconds: round(durationOf(join(SAMPLES, name)), 2), speechEnd: speechEnd && round(speechEnd, 2) });
    }
    listed.push({
      n: i + 1, voiceId: voice.id, libraryVoiceId: v.id, publicOwnerId: v.ownerId ?? null, name: v.name, gender: v.gender ?? null,
      age: v.age ?? null, accent: v.accent ?? null, locale: v.locale ?? null, useCase: v.useCase ?? null, description: v.description ?? '',
      usage: v.usage ?? null, preview: v.preview ?? null, files,
    });
  }
  const after = await credits();
  writeJson(join(SAMPLES, 'hlasy.json'), {
    model, generated: new Date().toISOString(),
    credits: before && after ? { used: after.used - before.used, periodUsed: after.used, periodLimit: after.limit, tier: after.tier } : null,
    voices: listed,
  });
  console.log(`\n${listed.length * years.length} samples in ${SAMPLES}`);
  if (before && after) console.log(`characters used: ${after.used - before.used} (period ${after.used} / ${after.limit})`);
}

// --------------------------------------------------------------------------------------------------------------- build

async function cmdBuild() {
  const texts = loadTexts();
  const model = texts.voice?.model ?? 'eleven_multilingual_v2';
  const voiceId = typeof opts.voice === 'string' ? opts.voice : texts.voice?.id;
  if (!voiceId) fail('no voice: write the chosen voice id into data/otvaranie-texty.json voice.id (or pass --voice <id>)');
  const settings = texts.voice?.settings;
  const lock = readJson(LOCK, { sentences: {}, music: [] });
  lock.sentences ??= {};
  mkdirSync(OUT, { recursive: true });
  const list = sentences(texts);
  const before = await credits();
  const manifest = { music: [], milestones: {}, photos: {} };
  const nextLock = { _comment: 'Written by tools/otvaranie-audio.mjs build: which text each MP3 was recorded from.', voice: voiceId, model, sentences: {}, music: [] };
  let made = 0;
  for (const s of list) {
    const hash = sentenceHash(texts, voiceId, s.text);
    const target = join(OUT, s.file);
    const old = lock.sentences[s.file];
    let entry;
    if (!opts.force && old?.hash === hash && existsSync(target)) {
      entry = old;
    } else {
      console.log(`${s.file}: ${s.text}`);
      const { audio, speechEnd } = await tts({ id: voiceId, ownerId: null, name: voiceId }, s.text, model, settings, languageOf(texts));
      const raw = join(scratch(), `raw-${s.file}`);
      writeFileSync(raw, audio);
      normalise(raw, target, { lufs: SPEECH_LUFS, mono: true });
      rmSync(raw, { force: true });
      entry = { hash, seconds: round(durationOf(target)), speechEnd: speechEnd === null ? null : round(speechEnd) };
      made++;
    }
    nextLock.sentences[s.file] = entry;
    const clip = { file: s.file, seconds: entry.seconds };
    if (s.kind === 'milestone') manifest.milestones[s.id] = { ...clip, text: s.text };
    else manifest.photos[s.id] = { ...clip, caption: s.caption, text: s.text };
  }

  // music: the chosen track(s), else what the last build chose (if its files are still there)
  if (typeof opts.music === 'string') {
    const files = opts.music.split(',').map(f => resolve(ROOT, f));
    if (files.length > 2) fail('at most two music tracks');
    for (const [i, f] of files.entries()) {
      if (!existsSync(f)) fail(`${f} not found`);
      const name = `hudba-${i + 1}.mp3`;
      console.log(`${name}: ${basename(f)} → ${MUSIC_LUFS} LUFS`);
      normalise(f, join(OUT, name), { lufs: MUSIC_LUFS, mono: false });
      nextLock.music.push({ file: name, source: basename(f), seconds: round(durationOf(join(OUT, name))) });
    }
  } else {
    nextLock.music = (lock.music ?? []).filter(m => existsSync(join(OUT, m.file)));
  }
  manifest.music = nextLock.music.map(m => ({ file: m.file, seconds: m.seconds }));

  // only files of this manifest stay in the folder (placeholders and dropped sentences leave)
  const keep = new Set([...list.map(s => s.file), ...manifest.music.map(m => m.file)]);
  for (const f of readdirSync(OUT)) {
    if (f.endsWith('.mp3') && !keep.has(f)) { rmSync(join(OUT, f)); console.log(`removed ${f}`); }
  }
  writeJson(join(OUT, 'manifest.json'), manifest);
  writeJson(LOCK, nextLock);

  const after = await credits();
  const size = [...keep].reduce((n, f) => n + readFileSync(join(OUT, f)).length, 0);
  console.log(`\nmanifest: ${Object.keys(manifest.milestones).length} milestones, ${Object.keys(manifest.photos).length} photos, `
    + `${manifest.music.length} music track(s); ${made} sentence(s) generated, ${(size / 1e6).toFixed(2)} MB in all`);
  if (before && after) console.log(`characters used: ${after.used - before.used} (period ${after.used} / ${after.limit})`);
  if (!manifest.music.length) console.log('no music yet: run `length`, then `music --seconds <n>`, then `build --music <file>`');
}

// -------------------------------------------------------------------------------------------------------------- length

/** Sentence length in seconds: the recorded file if its text is current, else an estimate from the words. */
function sentenceSeconds(texts, lock) {
  const voiceId = texts.voice?.id || lock.voice;
  let estimated = 0;
  const of = (file, text) => {
    const e = lock.sentences?.[file];
    if (e && voiceId && e.hash === sentenceHash(texts, voiceId, text)) return e.seconds;
    estimated++;
    return 0.4 + text.split(/\s+/).filter(Boolean).length / 2.4; // ~2.4 words/s for a calm Slovak narration
  };
  return { of, estimated: () => estimated };
}

async function cmdLength() {
  const { register } = await import('tsx/esm/api');
  register();
  const timeline = await import(pathToFileURL(join(ROOT, 'apps/web/src/globe/timeline.ts')).href);
  const show = await import(pathToFileURL(join(ROOT, 'apps/web/src/lib/show.ts')).href);
  const { MILESTONES, TUKE_FOUNDED } = await import(pathToFileURL(join(ROOT, 'packages/shared/src/constants.ts')).href);
  const core = readFileSync(join(ROOT, 'apps/web/src/globe/core.ts'), 'utf8');
  const constOf = name => {
    const m = new RegExp(`const ${name}\\s*=\\s*([\\d.]+)`).exec(core);
    if (!m) fail(`${name} not found in core.ts`);
    return Number(m[1]);
  };
  const FINALE_SECONDS = constOf('FINALE_GAP') + constOf('FINALE_SPAN') + constOf('GUEST_LANDING');

  const texts = loadTexts();
  const lock = readJson(LOCK, { sentences: {} });
  const secs = sentenceSeconds(texts, lock);

  // the places as the API serves them (apps/api/src/snapshot.ts): one per city, since = earliest dated link
  const d = JSON.parse(readFileSync(join(ROOT, 'data/tuke_cooperation.json'), 'utf8'));
  const since = new Map();
  for (const i of d.institutions) for (const l of i.links) {
    const y = /^\d{4}/.test(l.since ?? '') ? Number(l.since.slice(0, 4)) : NaN;
    if (y && !(since.get(i.city_id) <= y)) since.set(i.city_id, y);
  }
  const places = d.cities.map(c => ({ id: c.id, distanceKm: c.distance_km, since: since.get(c.id) ?? null }));
  // the ball is in 2027 (the dataset already reaches 2027, so this matches core.ts on the night)
  const year = Number(opts.year ?? Math.max(2027, new Date().getFullYear()));
  const last = Math.max(year, ...places.map(p => p.since ?? 0));
  const yearOf = p => Math.min(last, Math.max(TUKE_FOUNDED, p.since ?? last));
  const perYear = new Map();
  for (const p of [...places].sort((a, b) => a.distanceKm - b.distanceKm)) perYear.set(yearOf(p), [...(perYear.get(yearOf(p)) ?? []), p]);

  // the archive photos of the opening (the public list is already capped per year, in timeline order)
  const source = typeof opts.archive === 'string' ? opts.archive : PROD_ARCHIVE;
  const list = /^https?:/.test(source) ? await fetch(source).then(r => { if (!r.ok) throw new Error(`${source} → ${r.status}`); return r.json(); })
    : JSON.parse(readFileSync(resolve(ROOT, source), 'utf8'));
  const photos = (list.photos ?? []).filter(() => list.on !== false);
  const manifest = { music: [], milestones: {}, photos: {} };
  for (const [y, text] of Object.entries(texts.milestones)) manifest.milestones[y] = { file: `m${y}.mp3`, seconds: secs.of(`m${y}.mp3`, text), text };
  for (const [id, p] of Object.entries(texts.photos)) manifest.photos[id] = { file: `p-${id.slice(0, 8)}.mp3`, seconds: secs.of(`p-${id.slice(0, 8)}.mp3`, p.text), caption: p.caption, text: p.text };
  const unspoken = photos.filter(p => !show.sentenceFor(manifest, p));

  const holds = show.yearHolds(photos, p => show.photoSlotSeconds(show.sentenceFor(manifest, p)));
  const plan = timeline.planYears({
    start: REVEAL_DELAY_S, first: TUKE_FOUNDED, last, perYear, milestones: new Set(MILESTONES.map(m => m.year)), holds,
    minimum: show.sentenceMinimum(manifest),
  });
  const lastLanding = Math.max(...plan.land.values());
  const yearsEnd = plan.years.at(-1).end;
  // Wall.tsx: music → intro → the timeline; after the last landing the guests' finale, then the music fades
  const ceremony = MUSIC_INTRO_S + Math.max(lastLanding + FINALE_SECONDS, yearsEnd) + MUSIC_FADE_S;
  const total = Math.ceil(ceremony);

  if (opts.json) { console.log(JSON.stringify({ seconds: total, lastLanding, yearsEnd, finale: FINALE_SECONDS })); return; }
  console.log(`archive photos: ${photos.length} from ${source}${unspoken.length ? ` (${unspoken.length} without a current sentence)` : ''}`);
  console.log(`sentences: ${Object.keys(manifest.milestones).length + Object.keys(manifest.photos).length}, `
    + `${secs.estimated() ? `${secs.estimated()} estimated from their words (not recorded yet)` : 'all from the recorded files'}`);
  console.log(`timeline ${TUKE_FOUNDED}–${last}: last landing ${lastLanding.toFixed(1)} s, years end ${yearsEnd.toFixed(1)} s, `
    + `photo holds ${[...holds.values()].reduce((a, b) => a + b, 0).toFixed(1)} s in ${holds.size} years`);
  console.log(`ceremony = intro ${MUSIC_INTRO_S} + max(last landing + finale ${FINALE_SECONDS.toFixed(2)}, years end) + fade ${MUSIC_FADE_S}`);
  console.log(`\nexpected length: ${total} s (${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')})`);
  console.log(`music: node tools/otvaranie-audio.mjs music --seconds ${total}`);
}

// --------------------------------------------------------------------------------------------------------------- music

async function cmdMusic() {
  const seconds = Number(opts.seconds);
  if (!(seconds >= 10)) fail('--seconds <n> is required (see `length`)');
  const variants = Number(opts.variants ?? 3);
  const texts = loadTexts();
  const prompt = typeof opts.prompt === 'string' ? opts.prompt : texts.music?.[0]?.prompt;
  if (!prompt) fail('no music prompt in data/otvaranie-texty.json');
  const model = typeof opts.model === 'string' ? opts.model : undefined;
  // one track up to the API's limit; longer: two tracks that overlap by MUSIC_OVERLAP_S (the player crossfades them)
  const parts = seconds * 1000 <= MUSIC_MAX_MS ? [seconds] : [Math.ceil(seconds / 2) + MUSIC_OVERLAP_S, Math.ceil(seconds / 2) + MUSIC_OVERLAP_S];
  if (parts.some(p => p * 1000 > MUSIC_MAX_MS)) fail(`more than ${(2 * MUSIC_MAX_MS) / 1000 - 2 * MUSIC_OVERLAP_S} s needs more than two tracks`);
  const prompts = parts.length === 1 ? [prompt]
    : [`${prompt} Part one of two: the quiet, dark beginning and the long, gradual rise; no ending, it keeps going.`,
       `${prompt} Part two of two: continues an ongoing rise at full momentum and builds to the grand, luminous finale.`];
  mkdirSync(MUSIC_DIR, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  for (let v = 1; v <= variants; v++) {
    for (const [i, s] of parts.entries()) {
      const name = `hudba-${stamp}-${v}${parts.length > 1 ? 'ab'[i] : ''}-${s}s.mp3`;
      console.log(`${name}: ${s} s`);
      const audio = await api('/v1/music', {
        method: 'POST', binary: true, query: { output_format: 'mp3_44100_128' },
        body: { prompt: prompts[i], music_length_ms: s * 1000, force_instrumental: true, ...(model ? { model_id: model } : {}) },
      });
      writeFileSync(join(MUSIC_DIR, name), audio);
      console.log(`  ${round(durationOf(join(MUSIC_DIR, name)), 1)} s decoded`);
    }
  }
  console.log(`\nvariants in ${MUSIC_DIR}; after the choice: node tools/otvaranie-audio.mjs build --music .data/otvaranie-hudba/<file>.mp3`
    + (parts.length > 1 ? '[,<file b>]' : ''));
}

// ---------------------------------------------------------------------------------------------------------------- main

const commands = { voices: cmdVoices, samples: cmdSamples, build: cmdBuild, length: cmdLength, music: cmdMusic };
if (!commands[mode]) {
  console.error('usage: node tools/otvaranie-audio.mjs voices | samples | build | length | music   (details at the top of the file)');
  process.exit(1);
}
commands[mode]().catch(e => fail(e.message));
