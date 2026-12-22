// npm run deploy:tuke [-- --go | --back | --accounts <file>]
// Puts deploy/ (npm run build:tuke) on the TUKE server over FTP with WinSCP, instead of the two zips in Plesk.
//   (nothing)          only reads: the build, what the server runs, the login and the folder of both FTP accounts
//   --go               uploads. API: everything beside the running version, then api.mjs changes place with the new one
//                      (two renames; the old one stays as api.mjs.old) and comes back when the new one does not answer.
//                      Web: only the files that differ from the server's, the pages after what they load.
//   --back             the previous api.mjs again
//   --accounts <file>  once per PC, run by the person who has the passwords: saves both FTP accounts for WinSCP in
//                      .data/winscp-tuke.ini (git-ignored; WinSCP only obfuscates a password). The file holds the
//                      server, "<name>_FE <password>" (web) and "<name>_BE <password>" (API), a line each.
// On the server it never touches web.config (Plesk's) or App_Data\.env (the passwords), downloads nothing over FTP and
// deletes nothing but its own api.mjs.old / api.mjs.new. Needs the TUKE network or VPN. Messages are in Slovak.
import { execSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const cfg = {
  build: join(root, 'deploy'),
  ini: join(root, '.data/winscp-tuke.ini'),
  web: 'https://srdcom.tuke.sk',
  api: 'https://api.srdcom.tuke.sk/app.js?/api',
  // SHA-256 of the FTP server's certificate: Plesk's own one, expired in 2024, so it is recognised by this fingerprint
  certificate: 'af:df:07:40:81:81:90:5c:9a:86:49:07:6e:11:dd:c1:ff:d4:44:82:7c:d7:06:51:81:05:29:f1:13:f0:4f:53',
  startSeconds: 60,
  ...JSON.parse(process.env.DEPLOY_TUKE ?? '{}'), // tests: other addresses, folders and certificate
};
/** What each account must see in its home folder, or in the site's folder below it. */
const SITES = {
  web: { name: 'ples-web', folder: 'httpdocs', has: ['index.html', 'build.txt', 'assets'] },
  api: { name: 'ples-api', folder: 'api.srdcom.tuke.sk', has: ['app.js', 'api.mjs', 'App_Data'] },
};
const PUT = 'put -nopreservetime -transfer=binary -resumesupport=off';

// ------------------------------------------------------------ pure parts (tools/deploy-tuke.test.mjs)
export function parseAccounts(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const host = lines.find(line => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(line));
  if (!host) throw new Error('V súbore chýba riadok s adresou servera.');
  const account = suffix => {
    const found = lines.map(line => line.match(/^(\S+)\s+(.+)$/)).find(m => m?.[1].endsWith(suffix));
    if (!found) throw new Error(`V súbore chýba riadok „meno${suffix} heslo“.`);
    return { user: found[1], password: found[2] };
  };
  return { host, web: account('_FE'), api: account('_BE') };
}

/** WinSCP reads PasswordPlain once and replaces it with its own form at the first start. */
export function iniOf({ host, web, api }) {
  const value = text => [...Buffer.from(text)].map(b => (/[A-Za-z0-9]/.test(String.fromCharCode(b)) ? String.fromCharCode(b) : `%${b.toString(16).toUpperCase().padStart(2, '0')}`)).join('');
  const site = (name, { user, password }) => [`[Sessions\\${name}]`, `HostName=${value(host)}`, 'PortNumber=21', `UserName=${value(user)}`,
    'FSProtocol=5', 'Ftps=3', `PasswordPlain=${value(password)}`, ''];
  return [...site(SITES.web.name, web), ...site(SITES.api.name, api), '[Configuration\\Interface]', 'CollectUsage=0', ''].join('\r\n');
}

export function webStages(files) {
  const stage = file => (file === 'build.txt' ? 2 : file.endsWith('.html') ? 1 : 0);
  return [0, 1, 2].map(n => files.filter(file => stage(file) === n)).filter(files => files.length);
}

export function checkFiles(files) {
  const own = files.find(file => ['web.config', '.env'].includes(basename(file).toLowerCase()));
  if (own) throw new Error(`Build obsahuje ${own}, ten patrí serveru. Nič som nenahral.`);
}

export function listingOf(output) {
  return new Map([...output.matchAll(/^([D-])\S*\s+\d+\s+(\d+)\s+\S+\s+\d+\s+[\d:]+\s+\d{4}\s+(.+?)\r?$/gm)].map(([, type, size, name]) => [name, type === 'D' ? null : Number(size)]));
}

// ------------------------------------------------------------ WinSCP
const work = () => (work.dir ??= mkdtempSync(join(tmpdir(), 'ples-deploy-')));

function winscp(site, commands) {
  const program = ['ProgramFiles(x86)', 'ProgramFiles', 'LOCALAPPDATA']
    .map(name => join(process.env[name] ?? '', name === 'LOCALAPPDATA' ? 'Programs' : '', 'WinSCP/WinSCP.com')).find(existsSync);
  if (!program) throw new Error('WinSCP tu nie je nainštalovaný.');
  if (!existsSync(cfg.ini)) throw new Error('Účty ešte nie sú uložené: npm run deploy:tuke -- --accounts "<súbor s účtami>"');
  const script = join(work(), 'winscp.txt');
  writeFileSync(script, ['option batch abort', 'option confirm off', `open ${site.name} -certificate="${cfg.certificate}" -timeout=30`, ...commands, 'exit', ''].join('\r\n'));
  const { status, stdout, error } = spawnSync(program, [`/ini=${cfg.ini}`, '/nointeractiveinput', `/script=${script}`], { encoding: 'utf8', windowsHide: true, timeout: 15 * 60_000 });
  if (status === 0) return stdout;
  // the reason without WinSCP's progress lines and questions (the "open ftpes://" line names the account)
  const said = (stdout ?? '').split(/\r?\n/).map(line => line.trim())
    .filter(line => line && !/^(batch |confirm |In scripting|open ftp|Connecting|TLS connection|Connected|Starting the|Session started|Active session|Continue connecting|\(\w\)|[D-]-{9} )|\| binary \|/.test(line));
  const reason = error?.message ?? [...new Set(said.slice(-4))].join(' ');
  const hint = /certificate rejected/.test(reason) ? ' (certifikát FTP servera nesedí s odtlačkom v tools/deploy-tuke.mjs)' : /Connection failed|time[d ]*out/i.test(reason) ? ' (je zapnutá VPN TUKE?)' : '';
  throw new Error(`${site.name}: ${reason}${hint}`);
}

/** The folder of the site as the account sees it, with its files: the account's home, or the site's folder below it. */
function locate(site) {
  const seen = files => site.has.every(name => files.has(name));
  let home = '/', files = listingOf(winscp(site, ['ls "/"']));
  if (!seen(files) && files.has(site.folder)) files = listingOf(winscp(site, [`ls "${home = `/${site.folder}/`}"`]));
  if (!seen(files)) throw new Error(`${site.name}: účet nevidí priečinok ${site.folder} (nie je tam ${site.has.filter(name => !files.has(name)).join(', ')}).`);
  return { ...site, home, files };
}

const folder = dir => `"${dir}\\*"`;

// ------------------------------------------------------------ the build and the live site
function filesOf(dir) {
  return readdirSync(dir, { recursive: true }).map(name => join(dir, name)).filter(path => statSync(path).isFile()).map(path => relative(dir, path).split('\\').join('/')).sort();
}

function readBuild() {
  const commitOf = name => (existsSync(join(cfg.build, name, 'build.txt')) ? readFileSync(join(cfg.build, name, 'build.txt'), 'utf8').match(/^commit (\S+)/m)?.[1] : undefined);
  const commit = commitOf('api'), head = cfg.head ?? execSync('git rev-parse --short=7 HEAD', { cwd: root, encoding: 'utf8' }).trim();
  if (!commit || commitOf('web') !== commit || commit !== head) {
    throw new Error(`Build v deploy/ nie je z posledného commitu (web ${commitOf('web') ?? 'chýba'}, API ${commit ?? 'chýba'}, repozitár ${head}): npm run build:tuke`);
  }
  const build = { commit, web: filesOf(join(cfg.build, 'web')), api: filesOf(join(cfg.build, 'api')) };
  checkFiles([...build.web, ...build.api]);
  return build;
}

const get = (url, seconds = 15) => fetch(url, { cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(seconds * 1000) });
const health = () => get(`${cfg.api}/health`).then(r => (r.ok ? r.json() : null)).catch(() => null);
const webCommit = () => get(`${cfg.web}/build.txt`).then(async r => (r.ok ? (await r.text()).match(/^commit (\S+)/m)?.[1] : null)).catch(() => null);
const databases = state => (Object.values(state?.databases ?? {}).every(db => db === 'up') ? 'databázy bežia' : `databázy ${JSON.stringify(state?.databases)}`);

/** The files of the web build that the server does not serve byte for byte. */
async function differing(files) {
  const rest = [...files], differ = [];
  const compare = async () => {
    for (let file = rest.pop(); file; file = rest.pop()) {
      const served = await get(`${cfg.web}/${encodeURI(file)}`, 120).then(async r => (r.status === 200 ? Buffer.from(await r.arrayBuffer()) : null))
        .catch(() => { throw new Error(`Web ${cfg.web} neodpovedá.`); });
      if (!served?.equals(readFileSync(join(cfg.build, 'web', file)))) differ.push(file);
    }
  };
  await Promise.all(Array.from({ length: 8 }, compare));
  return differ.sort();
}

async function answers(commit) {
  for (const end = Date.now() + cfg.startSeconds * 1000; ; await sleep(2000)) {
    const state = await health();
    if (state && (!commit || state.commit === commit)) return state;
    if (Date.now() > end) return null;
  }
}

// ------------------------------------------------------------ upload
/** A folder with copies of these files, laid out for one put. */
function staged(name, files) {
  const dir = join(work(), name);
  for (const [target, source] of files) cpSync(source, join(dir, target), { recursive: true });
  return dir;
}

function backToOld(api) {
  const files = locate(api).files;
  if (!files.has('api.mjs.old')) throw new Error('Na serveri nie je predošlá verzia (api.mjs.old).');
  winscp(api, [...(files.has('api.mjs.new') ? [`rm "${api.home}api.mjs.new"`] : []), `mv "${api.home}api.mjs" "${api.home}api.mjs.new"`, `mv "${api.home}api.mjs.old" "${api.home}api.mjs"`]);
}

async function deployApi(api, build, before) {
  const local = file => join(cfg.build, 'api', file);
  // while the old version runs: nothing here is read by it again except the snapshot, at the next start
  const beside = build.api.filter(file => !['api.mjs', 'app.js', 'iisnode.yml', 'build.txt'].includes(file));
  winscp(api, [`${PUT} ${folder(staged('api', [...beside.map(file => [file, local(file)]), ['api.mjs.new', local('api.mjs')]]))} "${api.home}"`]);
  const uploaded = locate(api).files.get('api.mjs.new');
  if (uploaded !== statSync(local('api.mjs')).size) throw new Error(`api.mjs sa nenahral celý (${uploaded} B). Beží stará verzia.`);
  try {
    winscp(api, [
      `${PUT} "${local('app.js')}" "${local('iisnode.yml')}" "${api.home}"`,
      ...(api.files.has('api.mjs.old') ? [`rm "${api.home}api.mjs.old"`] : []),
      `mv "${api.home}api.mjs" "${api.home}api.mjs.old"`,
      `mv "${api.home}api.mjs.new" "${api.home}api.mjs"`,
      `${PUT} "${local('build.txt')}" "${api.home}"`,
    ]);
  } catch (e) {
    try {
      if (!listingOf(winscp(api, [`ls "${api.home}"`])).has('api.mjs')) winscp(api, [`mv "${api.home}api.mjs.old" "${api.home}api.mjs"`]);
    } catch {
      throw new Error(`Na serveri možno chýba api.mjs a API potom nenabehne. V Plesku (${SITES.api.folder}) premenuj api.mjs.old na api.mjs. ${e.message}`);
    }
    const state = await answers();
    throw new Error(`Výmena súborov API neprešla, ${state ? `beží ${state.commit}` : 'API neodpovedá'}. ${e.message}`);
  }
  const state = await answers(build.commit);
  if (state) return console.log(`API        ${state.commit} beží, ${databases(state)}`);
  if (!before) throw new Error(`API neodpovedá ako ${build.commit}. Neodpovedalo ani predtým, novú verziu som tam nechal.`);
  backToOld(api);
  const old = await answers();
  throw new Error(`Nová verzia API do ${cfg.startSeconds} s neodpovedala, vrátil som starú${old ? ` (${old.commit} beží)` : ', ale neodpovedá ani tá'}. Dôvod je v App_Data\\iisnode na serveri.`);
}

async function deployWeb(web, build, files) {
  webStages(files).forEach((stage, i) => winscp(web, [`${PUT} ${folder(staged(`web${i}`, stage.map(file => [file, join(cfg.build, 'web', file)])))} "${web.home}"`]));
  let left = await differing(files);
  for (let i = 0; left.length && i < 5; i++) { await sleep(2000); left = await differing(files); }
  if (left.length) throw new Error(`Web: server ešte neposiela nové súbory: ${left.slice(0, 5).join(', ')}`);
  console.log(`web        ${build.commit} beží, všetkých ${build.web.length} súborov sedí s buildom`);
}

// ------------------------------------------------------------ command line
async function main(args) {
  const known = ['--go', '--back', '--accounts'];
  if (args.some((arg, i) => !known.includes(arg) && args[i - 1] !== '--accounts')) throw new Error(`Neznámy parameter. Skript pozná: ${known.join(', ')}`);
  if (args.includes('--accounts')) {
    const file = args[args.indexOf('--accounts') + 1];
    if (!file || !existsSync(file)) throw new Error('Za --accounts patrí cesta k súboru s účtami.');
    const saved = cfg.ini;
    cfg.ini = `${saved}.new`; // tried first: accounts that work are only replaced by accounts that work
    mkdirSync(dirname(saved), { recursive: true });
    writeFileSync(cfg.ini, iniOf(parseAccounts(readFileSync(file, 'utf8'))));
    const failed = Object.values(SITES).filter(site => {
      try { console.log(`${site.name}   prihlásenie v poriadku, priečinok ${locate(site).home}`); } catch (e) { console.log(`CHYBA: ${e.message}`); return true; }
    });
    if (failed.length) {
      rmSync(cfg.ini);
      throw new Error('Účty som neuložil. Oprav príčinu a spusti to znova.');
    }
    renameSync(cfg.ini, saved);
    return console.log('Účty sú uložené, na server som nič nenahral.');
  }
  if (args.includes('--back')) {
    backToOld(locate(SITES.api));
    const state = await answers();
    if (!state) throw new Error('Predošlá verzia je späť, ale API neodpovedá.');
    return console.log(`API        ${state.commit} beží, ${databases(state)}`);
  }
  const build = readBuild();
  const [before, onWeb] = await Promise.all([health(), webCommit()]);
  console.log(`build      ${build.commit}`);
  console.log(`na serveri web ${onWeb ?? 'neodpovedá'}, API ${before ? `${before.commit}, ${databases(before)}` : 'neodpovedá'}`);
  const web = locate(SITES.web), api = locate(SITES.api);
  console.log(`účty       ${web.name} v ${web.home}, ${api.name} v ${api.home}`);
  const files = await differing(build.web);
  console.log(`zmeny      web ${files.length} z ${build.web.length} súborov, API ${before?.commit === build.commit ? 'rovnaká verzia' : 'nová verzia'}`);
  if (!args.includes('--go')) return console.log('Nič som nenahral. Nasadenie: npm run deploy:tuke -- --go');
  if (before?.commit !== build.commit) await deployApi(api, build, before);
  if (files.length) await deployWeb(web, build, files);
  console.log('Hotovo.');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await main(process.argv.slice(2));
  } catch (e) {
    console.error(`CHYBA: ${e.message}`);
    process.exitCode = 1;
  } finally {
    if (work.dir) rmSync(work.dir, { recursive: true, force: true });
  }
}
