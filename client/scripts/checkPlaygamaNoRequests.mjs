#!/usr/bin/env node
// Zero-request gate for the Playgama build (design/game/WEB_PORTALS.md §11.7).
//
// Playgama's sandbox lets nothing out except Playgama's own hosts, and the build is offline-only on
// purpose: every backend base is baked empty, so the game never tries. This gate makes that a
// property of the emitted files rather than of a webpack branch someone has to remember: it scans
// `dist/` for every absolute http(s)/ws(s) host and fails on any host that is not on ALLOWED below.
// A host on ALLOWED is either the Bridge SDK itself or a string that is never fetched (an XML
// namespace, a licence comment) — each with its reason, so adding one is a decision, not a reflex.
//
// It also checks the shape Bridge's upload check wants: index.html at the root, the Bridge script
// tag in it, and playgama-bridge-config.json beside it.
//
// Usage: node scripts/checkPlaygamaNoRequests.mjs [--dist=dist]   (cwd = client/, after the build).
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';

const hit = process.argv.find((a) => a.startsWith('--dist='));
const DIST = resolve(process.cwd(), hit ? hit.slice('--dist='.length) : 'dist');
const BRIDGE_SCRIPT = 'https://bridge.playgama.com/v2/stable/playgama-bridge.js';

/** Hosts that may appear in the build, and why each is not a request of ours. */
const ALLOWED = new Map([
  ['bridge.playgama.com', 'the Bridge SDK script tag — the one request the sandbox allows'],
  ['www.w3.org', 'XML/SVG namespace URIs in pixi and the DOM helpers; never fetched'],
  ['pixijs.com', "pixi's console banner string"],
  ['github.com', 'a licence comment inside a pixi shader source'],
  ['www.apple.com', "the iOS consent dialog's Apple EULA link — that dialog never opens on a portal build"],
  // Only the site host: the backend (api.gamestao.com) stays forbidden, that is the point of the gate.
  ['nivara.gamestao.com', "legalUrl()'s absolute branch for native shells; on playgama it returns a relative path and canOpenExternalLinks() is false"],
]);

const TEXT = new Set(['.js', '.mjs', '.html', '.css', '.json', '.txt', '.map', '.webmanifest']);
const URL_RE = /\b(?:https?|wss?):\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)*)(?::\d+)?/gi;

function fail(msg) {
  console.error(`\n❌ ${msg}\n`);
  process.exit(1);
}

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}

if (!existsSync(DIST)) fail(`no ${DIST} — run the Playgama build first`);
const index = join(DIST, 'index.html');
if (!existsSync(index)) fail('dist/index.html is missing — Bridge wants index.html at the archive root');
const html = readFileSync(index, 'utf8');
if (!html.includes(BRIDGE_SCRIPT)) fail(`dist/index.html does not load ${BRIDGE_SCRIPT}`);
if (/rel=["']?(?:preconnect|dns-prefetch)/i.test(html)) fail('dist/index.html has a preconnect / dns-prefetch link — that is a connection too');
if (!existsSync(join(DIST, 'playgama-bridge-config.json'))) fail('dist/playgama-bridge-config.json is missing');

/** host → files it appears in */
const found = new Map();
let scanned = 0;
for (const file of walk(DIST)) {
  if (!TEXT.has(extname(file).toLowerCase())) continue;
  scanned++;
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(URL_RE)) {
    const host = m[1].toLowerCase();
    if (!found.has(host)) found.set(host, new Set());
    found.get(host).add(relative(DIST, file).replace(/\\/g, '/'));
  }
}

const bad = [...found].filter(([host]) => !ALLOWED.has(host));
if (bad.length) {
  const lines = bad.map(([host, files]) => `  ${host}  (${[...files].slice(0, 3).join(', ')}${files.size > 3 ? ', …' : ''})`);
  fail(`the Playgama build names hosts outside the sandbox allow-list:\n${lines.join('\n')}\n\n` +
    'Either the code path that uses it must not ship in this build, or — if it is never fetched — add it to ALLOWED with the reason.');
}
console.log(`✅ Playgama zero-request gate: ${scanned} text files, hosts seen: ${[...found.keys()].join(', ') || 'none'}`);
