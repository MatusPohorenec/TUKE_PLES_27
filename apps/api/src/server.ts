/**
 * Node server of the API, the same code everywhere:
 *  - local development (npm run dev): http://localhost:8787/api/… – Vite proxies /api here
 *  - IIS on the TUKE Plesk server: tools/build-tuke.mjs bundles this file into api.mjs, iisnode starts it
 *    through app.js and passes a named pipe (not a port number) in PORT
 * The bundle runs on Node.js 18, the version of the TUKE server (see README.md).
 */
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { getRequestListener } from '@hono/node-server';
import { applyEnvFile, loadEnv } from '@ples/db';

const iis = Boolean(process.env.IISNODE_VERSION);
loadEnv();
if (iis) {
  // Plesk manages web.config at TUKE, so the settings live in App_Data\.env next to the bundle:
  // IIS never serves anything from App_Data
  const file = fileURLToPath(new URL('./App_Data/.env', import.meta.url));
  if (existsSync(file)) applyEnvFile(file);
  else console.error(`[api] ${file} not found: no database, no admin (copy App_Data/.env.example)`);
}
const { app } = await import('./app.ts');
const { guestMails } = await import('./lib/guestmail.ts');
const target = iis ? process.env.PORT! : Number(process.env.API_PORT ?? 8787);
const listener = getRequestListener(app.fetch);

createServer((req, res) => {
  // The Plesk web.config of the API site has no rewrite to app.js, so IIS gives iisnode only the startup file
  // itself. Until 2026-12 the web called https://api.srdcom.tuke.sk/app.js/api/… (path info). Since Plesk
  // Obsidian 18.0.81 Update 5 („IIS no longer directly serves files from the document root of a website with a
  // Node.js application"), a URL Rewrite rule of Plesk answers 404 to every URL that maps to a file of the site
  // except /app.js exactly, path info included. A query string still reaches iisnode, so the web calls
  // https://api.srdcom.tuke.sk/app.js?/api/… and the path travels in the query: route it as the request path.
  // The path-info form stays accepted (local tests, and a server that still passes it).
  const url = req.url ?? '';
  if (url.startsWith('/app.js?/')) req.url = url.slice('/app.js?'.length);
  else if (url.startsWith('/app.js/')) req.url = url.slice('/app.js'.length);
  listener(req, res);
}).listen(target, () => {
  console.log(iis ? `[api] listening on ${target} (iisnode ${process.env.IISNODE_VERSION}, node ${process.version})` : `[api] http://localhost:${target}/api/health`);
  guestMails.look(); // confirmations that the previous process could not send any more
});
