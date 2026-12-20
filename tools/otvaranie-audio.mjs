#!/usr/bin/env node
/**
 * Narration and music of the ball wall's ceremonial opening, generated with ElevenLabs from data/otvaranie-texty.json.
 *
 *   node tools/otvaranie-audio.mjs voices                 Slovak-capable voices of the shared library (no credits)
 *   node tools/otvaranie-audio.mjs samples [--voices a,b,c] [--model <id>[,<id>]] [--texts intro,1952,<photo id>]
 *                                                         each voice (default: 3 picked from the library) × each model
 *                                                         (default: the texts file's voice.model) × each text
 *                                                         (default 1952,2027; intro, milestone years, photo ids or
 *                                                         their first 8 characters; --years is the old name) →
 *                                                         .data/otvaranie-ukazky/<n>-<voice>-<model>-<text>.mp3 +
 *                                                         hlasy.json; the voice settings are the texts file's
 *   node tools/otvaranie-audio.mjs build [--voice <id>] [--music <file>[,<file>]] [--force]
 *                                                         one MP3 per sentence (intro.mp3 if the texts file has an
 *                                                         intro, m<year>.mp3, p-<id8>.mp3) + manifest.json in
 *                                                         apps/web/public/audio/otvaranie/ (music optional)
 *   node tools/otvaranie-audio.mjs length [--archive <url|file>]
 *                                                         the ceremony's expected length in seconds: the music's
 *                                                         opening, the intro, the timeline (timeline.ts with the real
 *                                                         dataset, the archive photos and the sentences), the tail,
 *                                                         the guests' finale and the music's fade (Wall.tsx)
 *   node tools/otvaranie-audio.mjs music --seconds <n> [--variants 3] [--model music_v1]
 *                                                         instrumental variants → .data/otvaranie-hudba/
 *
 * Order: samples → the user picks a voice and a model (written into the texts file's voice.id and voice.model) →
 * build (sentences) → length → music --seconds <length> → the user picks a track → build --music
 * .data/otvaranie-hudba/<file>.mp3.
 *
 * The texts file (data/otvaranie-texty.json): voice { id, model, language (default sk), settings (optional, the API's
 * voice_settings: stability, similarity_boost, style, use_speaker_boost, speed) }, intro (optional: "intro": "<text>",
 * a few words about TUKE spoken after the music's opening, before the timeline), milestones { "<year>": "<text>" },
 * photos { "<archive photo id>": { caption, text } }, music [{ prompt }]. The lock's hash holds the voice, the model,
 * the language, the settings and the text: a change of any of them generates that sentence again.
 *
 * Models (checked in the ElevenLabs docs on 2026-12-08, not by calling the API):
 *   eleven_multilingual_v2  the request as before: language_code (the docs call it unsupported for multilingual v2, and
 *                           an unsupported code is ignored; the 37 clips of 2026-12-08 were made so) + voice.settings
 *   eleven_v3               Slovak (sk) is one of its 70+ languages, ≤ 5 000 characters per request; language_code,
 *                           and of voice.settings only the stability (similarity, speaker boost and speed are not
 *                           available for v3), snapped to its presets 0 Creative · 0.5 Natural · 1 Robust (a note is
 *                           printed when a value moves)
 *   any other model         as eleven_multilingual_v2
 * If the with-timestamps endpoint refuses a model (400/422 not about the voice), the plain endpoint gives the same
 * audio without the speech end (speechEnd null in the lock). Compare the narration of two models with one voice:
 *   node tools/otvaranie-audio.mjs samples --voices 56AoDkrOh6qfVPDXZ7Pt --model eleven_multilingual_v2,eleven_v3 --texts intro,1952,1966
 * and, once the user has chosen, write the model into voice.model and run build (every sentence is generated again).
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
const PROD_ARCHIVE = 'https://api.srdcom.tuke.sk/app.js?/api/events/ples-2027/archive';

const SPEECH_LUFS = -16;
const MUSIC_LUFS = -20;
/** Eleven Music's longest track (ms); a longer ceremony gets two tracks that the player crossfades. */
const MUSIC_MAX_MS = 600_000;
/** Overlap of two music tracks (s), so the second can crossfade in before the first ends. */
const MUSIC_OVERLAP_S = 10;

/** The intro's file in the manifest (and the key of `samples --texts intro`). */
const INTRO_FILE = 'intro.mp3';
/** eleven_v3's stability presets: Creative, Natural, Robust. */
const V3_STABILITY = [0, 0.5, 1];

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

/** The texts file's intro ("intro": "<text>"), null when it has none (missing or blank). */
function introOf(texts) {
  if (texts.intro === undefined || texts.intro === null) return null;
  if (typeof texts.intro !== 'string') fail('"intro" in data/otvaranie-texty.json must be a text');
  return texts.intro.trim() ? texts.intro : null;
}

/** Every sentence of the texts file: the intro (if any), the milestones, the photos; the manifest's place and text. */
function sentences(texts) {
  const list = [];
  const intro = introOf(texts);
  if (intro) list.push({ kind: 'intro', id: 'intro', file: INTRO_FILE, text: intro });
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

const noted = new Set();
const noteOnce = message => { if (!noted.has(message)) { noted.add(message); console.log(`  note: ${message}`); } };

/**
 * The request body for a model (see the header): eleven_v3 gets language_code and of the voice settings only the
 * stability, snapped to one of its presets; every other model the body as before (language_code + all settings).
 */
function ttsBody(text, model, settings, language) {
  const body = { text, model_id: model, ...(language ? { language_code: language } : {}) };
  if (model !== 'eleven_v3') return settings ? { ...body, voice_settings: settings } : body;
  const ignored = Object.keys(settings ?? {}).filter(k => k !== 'stability');
  if (ignored.length) noteOnce(`eleven_v3: ${ignored.join(', ')} not sent (not available for v3)`);
  const asked = settings?.stability;
  if (typeof asked !== 'number') return body; // the voice's own settings
  const stability = V3_STABILITY.reduce((best, s) => (Math.abs(s - asked) < Math.abs(best - asked) ? s : best));
  if (stability !== asked) noteOnce(`eleven_v3: stability ${asked} → ${stability} (its presets: 0 Creative, 0.5 Natural, 1 Robust)`);
  return { ...body, voice_settings: { stability } };
}

/** Models whose with-timestamps request was refused: the plain endpoint from then on. */
const noTimestamps = new Set();

/**
 * TTS, with timestamps where the model allows it (the speech end goes into the lock), else the plain endpoint. Any
 * voice id may be used (library voices work directly by their id); only if the API refuses the voice and its owner is
 * known is it added to the account once (that needs the key's voices_write permission).
 */
async function tts(voice, text, model, settings, language) {
  const request = { method: 'POST', query: { output_format: 'mp3_44100_128' }, body: ttsBody(text, model, settings, language) };
  const plain = async id => ({ audio: await api(`/v1/text-to-speech/${id}`, { ...request, binary: true }), speechEnd: null });
  const call = async id => {
    if (noTimestamps.has(model)) return plain(id);
    let r;
    try {
      r = await api(`/v1/text-to-speech/${id}/with-timestamps`, request);
    } catch (e) {
      // a refusal that is not about the voice: maybe this model has no timestamps; the plain endpoint tells (if it
      // refuses too, its error is the one that explains)
      if (!(e.status === 400 || e.status === 422) || /voice/i.test(e.body ?? '')) throw e;
      const out = await plain(id);
      noTimestamps.add(model);
      noteOnce(`${model}: with-timestamps refused (${e.status}), the plain endpoint is used (no speech end)`);
      return out;
    }
    const ends = r.alignment?.character_end_times_seconds ?? [];
    return { audio: Buffer.from(r.audio_base64, 'base64'), speechEnd: ends.length ? ends.at(-1) : null };
  };
  try {
    return await call(voice.id);
  } catch (e) {
    if (!voice.ownerId || !(e.status === 400 || e.status === 404 || e.status === 422) || !/voice/i.test(e.body ?? '')) throw e;
    console.log(`  adding the shared voice ${voice.name} to the account`);
    const added = await api(`/v1/voices/add/${voice.ownerId}/${voice.id}`, { method: 'POST', body: { new_name: `${voice.name} (ples)` } });
    voice.id = added.voice_id;
    return call(voice.id);
  }
}

// ------------------------------------------------------------------------------------------------------------- samples

/** A text to sample: intro, a milestone year, or a photo by its id (or the id's first 8 or more characters). */
function sampleText(texts, key) {
  if (key === 'intro') {
    const intro = introOf(texts);
    if (!intro) fail('no intro in data/otvaranie-texty.json ("intro": "<text>")');
    return { key, text: intro };
  }
  if (typeof texts.milestones?.[key] === 'string') return { key, text: texts.milestones[key] };
  const photos = key.length >= 8 ? Object.entries(texts.photos ?? {}).filter(([id]) => id.startsWith(key)) : [];
  if (photos.length === 1) return { key: `p-${photos[0][0].slice(0, 8)}`, text: photos[0][1].text };
  fail(photos.length > 1 ? `${key} matches ${photos.length} photos: give more of the id` : `no sentence for ${key} (intro, a milestone year or a photo id)`);
}

async function cmdSamples() {
  const texts = loadTexts();
  const list = s => String(s).split(',').map(x => x.trim()).filter(Boolean);
  const models = list(typeof opts.model === 'string' ? opts.model : texts.voice?.model ?? 'eleven_multilingual_v2');
  const wanted = list(typeof opts.texts === 'string' ? opts.texts : typeof opts.years === 'string' ? opts.years : '1952,2027');
  if (!models.length || !wanted.length) fail('--model and --texts need at least one value');
  const chosenTexts = wanted.map(k => sampleText(texts, k));
  const settings = texts.voice?.settings;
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
    for (const model of models) {
      for (const s of chosenTexts) {
        const name = `${i + 1}-${slug(v.name)}-${model}-${s.key}.mp3`;
        console.log(`${name}: ${v.name} (${v.gender ?? '?'}, ${v.accent ?? '?'}), ${model}`);
        const { audio, speechEnd } = await tts(voice, s.text, model, settings, languageOf(texts));
        const raw = join(scratch(), `raw-${name}`);
        writeFileSync(raw, audio);
        normalise(raw, join(SAMPLES, name), { lufs: SPEECH_LUFS, mono: true });
        rmSync(raw, { force: true });
        files.push({
          file: name, model, text: s.key, seconds: round(durationOf(join(SAMPLES, name)), 2), speechEnd: speechEnd && round(speechEnd, 2),
        });
      }
    }
    listed.push({
      n: i + 1, voiceId: voice.id, libraryVoiceId: v.id, publicOwnerId: v.ownerId ?? null, name: v.name, gender: v.gender ?? null,
      age: v.age ?? null, accent: v.accent ?? null, locale: v.locale ?? null, useCase: v.useCase ?? null, description: v.description ?? '',
      usage: v.usage ?? null, preview: v.preview ?? null, files,
    });
  }
  const after = await credits();
  writeJson(join(SAMPLES, 'hlasy.json'), {
    models, texts: Object.fromEntries(chosenTexts.map(s => [s.key, s.text])), settings: settings ?? null, language: languageOf(texts),
    generated: new Date().toISOString(),
    credits: before && after ? { used: after.used - before.used, periodUsed: after.used, periodLimit: after.limit, tier: after.tier } : null,
    voices: listed,
  });
  console.log(`\n${listed.length * models.length * chosenTexts.length} samples in ${SAMPLES}`);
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
  // the manifest's order: music, intro (only with an intro text), milestones, photos
  const manifest = { music: [], intro: undefined, milestones: {}, photos: {} };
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
    if (s.kind === 'intro') manifest.intro = { ...clip, text: s.text };
    else if (s.kind === 'milestone') manifest.milestones[s.id] = { ...clip, text: s.text };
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
  console.log(`\nmanifest: ${manifest.intro ? 'intro, ' : 'no intro, '}${Object.keys(manifest.milestones).length} milestones, `
    + `${Object.keys(manifest.photos).length} photos, ${manifest.music.length} music track(s); ${made} sentence(s) generated, `
    + `${(size / 1e6).toFixed(2)} MB in all`);
  if (manifest.intro) console.log('the ceremony is longer with the intro: check the music against `length`');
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
  // the wall's own timing around the timeline, read from its sources (so this never drifts from the wall)
  const sources = { 'core.ts': 'apps/web/src/globe/core.ts', 'Wall.tsx': 'apps/web/src/pages/Wall.tsx' };
  const read = Object.fromEntries(Object.entries(sources).map(([name, path]) => [name, readFileSync(join(ROOT, path), 'utf8')]));
  const constOf = (file, name) => {
    const m = new RegExp(`const ${name}\\s*=\\s*([\\d._]+)`).exec(read[file]);
    if (!m) fail(`${name} not found in ${file}`);
    return Number(m[1].replace(/_/g, ''));
  };
  const musicIntro = constOf('Wall.tsx', 'MUSIC_INTRO_MS') / 1000; // the music opens before the first words
  const tail = constOf('Wall.tsx', 'CEREMONY_TAIL'); // after the timeline (and the sentence speaking then)
  const fade = constOf('Wall.tsx', 'MUSIC_FADE_S'); // the music's fade after the guests' finale
  const revealDelay = constOf('core.ts', 'REVEAL_DELAY'); // the ceremony's opening is no change of scene
  const guestFinale = constOf('core.ts', 'FINALE_SPAN') + constOf('core.ts', 'GUEST_LANDING'); // GUEST_FINALE_SECONDS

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
  const introText = introOf(texts);
  const intro = introText ? secs.of(INTRO_FILE, introText) : 0;
  for (const [y, text] of Object.entries(texts.milestones)) manifest.milestones[y] = { file: `m${y}.mp3`, seconds: secs.of(`m${y}.mp3`, text), text };
  for (const [id, p] of Object.entries(texts.photos)) manifest.photos[id] = { file: `p-${id.slice(0, 8)}.mp3`, seconds: secs.of(`p-${id.slice(0, 8)}.mp3`, p.text), caption: p.caption, text: p.text };
  const unspoken = photos.filter(p => !show.sentenceFor(manifest, p));

  const holds = show.yearHolds(photos, p => show.photoSlotSeconds(show.sentenceFor(manifest, p)));
  const plan = timeline.planYears({
    start: revealDelay, first: TUKE_FOUNDED, last, perYear, milestones: new Set(MILESTONES.map(m => m.year)), holds,
    minimum: show.sentenceMinimum(manifest),
  });
  const lastLanding = Math.max(...plan.land.values());
  const yearsEnd = plan.years.at(-1).end;
  // Wall.tsx: the music opens → the intro (+ pad) → the timeline until its last year is over (its archive photos
  // included; every sentence fits its year or photo, so none is still speaking then) → the tail → the guests' finale
  // (on the night there are guests; with none the fade starts after the tail) → the music fades
  const introPart = intro ? intro + show.SENTENCE_PAD : 0;
  const timelineEnd = Math.max(lastLanding, yearsEnd);
  const ceremony = musicIntro + introPart + timelineEnd + tail + guestFinale + fade;
  const total = Math.ceil(ceremony);

  if (opts.json) {
    console.log(JSON.stringify({ seconds: total, musicIntro, intro: introPart, lastLanding, yearsEnd, tail, finale: guestFinale, fade }));
    return;
  }
  console.log(`archive photos: ${photos.length} from ${source}${unspoken.length ? ` (${unspoken.length} without a current sentence)` : ''}`);
  console.log(`sentences: ${(introText ? 1 : 0) + Object.keys(manifest.milestones).length + Object.keys(manifest.photos).length}`
    + `${introText ? ' (intro included)' : ' (no intro)'}, `
    + `${secs.estimated() ? `${secs.estimated()} estimated from their words (not recorded yet)` : 'all from the recorded files'}`);
  console.log(`timeline ${TUKE_FOUNDED}–${last}: last landing ${lastLanding.toFixed(1)} s, years end ${yearsEnd.toFixed(1)} s, `
    + `photo holds ${[...holds.values()].reduce((a, b) => a + b, 0).toFixed(1)} s in ${holds.size} years`);
  console.log(`ceremony = music's opening ${musicIntro} + intro ${introPart.toFixed(1)} + timeline ${timelineEnd.toFixed(1)} `
    + `+ tail ${tail} + guests' finale ${guestFinale.toFixed(2)} + fade ${fade}`);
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
