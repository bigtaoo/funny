// Record one real practice match against the AI as raw frames, for the itch.io trailer / GIF cover.
//
// What it does: registers a fresh account, starts a practice match (lobbyCb.onStartGame), then
// plays it out with the same "first affordable card into the first free attack lane" policy as
// client/test/browser/captureEndStats.spec.ts — except cards are DRAGGED from the hand onto the
// board (a visible drag reads on video; a tap-tap does not). Frames come from CDP
// Page.startScreencast (JPEG, with real timestamps), not Playwright's recordVideo, whose 25 fps
// VP8 at a fixed low bitrate smears the paper texture.
//
// Prereqs — the local backend + e2e dev server from capture-store-screenshots.mjs's header
// (Mongo rs0 on 27017, metaserver/commercial/worldsvc, `npm --prefix client run start:e2e` on
// 9096). No seeded account needed: a fresh account's practice AI is the easiest tier, so the match
// is winnable by the scripted policy.
//
// Run:  node art/scripts/capture-trailer.mjs <outDir>
// Out:  <outDir>/frames/NNNNN.jpg, <outDir>/frames.txt (ffmpeg concat list with real durations),
//       <outDir>/events.json (match-clock offsets of plays, base-HP changes, game over) — used to
//       locate the cut points roughly. Encoding to MP4/GIF: art/scripts/encode-trailer.mjs; see
//       design/game/WEB_PORTALS.md §6.
//
// Headed Chrome (channel 'chrome') on purpose: the headless swiftshader path renders at a few fps,
// which turns the match into a slideshow. Keep the window unobscured while it records.

import pw from 'file:///D:/funny/client/node_modules/@playwright/test/index.js';
import { mkdirSync, writeFileSync } from 'node:fs';
const { chromium } = pw;
const [OUT] = process.argv.slice(2);
if (!OUT) { console.error('usage: node capture-trailer.mjs <outDir>'); process.exit(1); }
mkdirSync(`${OUT}/frames`, { recursive: true });

// server/engine/src/config.ts ATTACK_LANES — cols 5/6 are the base.
const ATTACK_LANES = [0, 1, 2, 3, 4, 7, 8, 9, 10, 11];
const MATCH_TIMEOUT_MS = 8 * 60_000;
// Lane the units stack into when nothing is attacking us (one lane off the central base cols).
const PUSH_LANE = 4;

const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--window-size=1296,860'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 160)));
const wait = (ms) => page.waitForTimeout(ms);
const screen = () => page.evaluate(() => window.__nwE2E?.state?.screen);
const waitScreen = (s, t = 30000) => page.waitForFunction((x) => window.__nwE2E?.state?.screen === x, s, { timeout: t });

// entry gate -> register -> lobby (a fresh account is routed through the FTUE level first; leave it)
await page.goto('http://localhost:9096/');
await waitScreen('entryGate', 60000);
await page.evaluate(() => window.__nwE2E.state.entryGateCb.onAnswered({ birthYear: 1990, granted: true }));
await waitScreen('login');
const loginId = 'trailer' + Date.now().toString(36);
const reg = await page.evaluate(([id]) => window.__nwE2E.state.loginCb.onRegister(id, 'password123', 'Inkwell'), [loginId]);
if (!reg?.ok) throw new Error('register failed: ' + JSON.stringify(reg));
for (let i = 0; i < 12 && (await screen()) !== 'lobby'; i++) {
  if ((await screen()) === 'game') await page.evaluate(() => window.__nwE2E.state.gameCb.onExitToLobby());
  await wait(1500);
}
await page.evaluate(() => window.__nwE2E.state.lobbyCb.onStartGame('AI'));
await wait(1200);
await page.evaluate(() => window.__nwE2E.state.showFeatureGuideCb?.());
await waitScreen('game');

// --- screencast ---
const cdp = await ctx.newCDPSession(page);
const frames = [];
cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
  const n = frames.length;
  writeFileSync(`${OUT}/frames/${String(n).padStart(5, '0')}.jpg`, Buffer.from(data, 'base64'));
  frames.push(metadata.timestamp);
  cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
});
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });
const t0 = Date.now() / 1000;
const events = [];
const ev = (kind, data = {}) => events.push({ t: +(Date.now() / 1000 - t0).toFixed(2), kind, ...data });

// Same policy as captureEndStats.spec.ts nextPlay(), plus a base-HP readout for the cut list.
const nextPlay = () => page.evaluate(([cols, PUSH_LANE]) => {
  const e2e = window.__nwE2E;
  if (e2e?.state?.screen === 'result') return { kind: 'done' };
  const core = e2e?.views?.manager?.current?.renderer?.core;
  if (!core) return { kind: 'idle' };
  const state = core.engine.state;
  const me = core.localPlayer(state);
  const foe = me === state.bottomPlayer ? state.topPlayer : state.bottomPlayer;
  const hp = { me: me.baseHp_fp / me.maxBaseHp_fp, foe: foe.baseHp_fp / foe.maxBaseHp_fp };
  if (core.gameEnded) return { kind: 'ended', hp, winner: state.winner, mine: core.layout.localSide };
  const toGlobal = (p) => { const g = core.container.toGlobal(p); return { x: g.x, y: g.y }; };
  // The enemy unit deepest into our half is the threat; meet it in its own lane. With no threat,
  // keep stacking one push lane so the attack actually reaches the enemy base.
  let enemy = null;
  for (const u of state.board.units.values()) {
    if (u.side === core.layout.localSide || u.isDead) continue;
    const d = Math.abs(u.row - core.localSpawnRow);
    if (!enemy || d < enemy.d) enemy = { col: u.col, row: u.row, d };
  }
  const want = enemy ? Math.round(enemy.col) : PUSH_LANE;
  const byDistance = [...cols].sort((a, b) => Math.abs(a - want) - Math.abs(b - want));
  const slots = me?.hand?.slots ?? [];
  // Spending every drop of ink on the cheapest unit clogs the hand with 12-14 ink towers/barracks
  // that never get played (first recordings lost that way). Save for the priciest usable card
  // unless an enemy is already deep in our half.
  const usable = (c) => c.cardType !== 'spell' || !!enemy;
  const target = Math.max(0, ...slots.filter((s) => s && usable(s.card)).map((s) => s.card.cost));
  const underThreat = !!enemy && enemy.d <= 6;
  const order = slots.map((s, i) => i).filter((i) => slots[i])
    .sort((a, b) => slots[b].card.cost - slots[a].card.cost);
  for (const i of order) {
    const slot = slots[i];
    if (slot.card.cost > me.ink || !usable(slot.card)) continue;
    if (!underThreat && slot.card.cost < target && me.ink < target + slot.card.cost) continue;
    const card = slot.card;
    let col = -1, row = -1;
    if (card.cardType === 'unit') {
      row = core.localSpawnRow;
      col = byDistance.find((c) => !state.board.isCellOccupiedByUnit(c, row)) ?? -1;
    } else if (card.cardType === 'building') {
      row = core.localBuildRow;
      col = byDistance.find((c) => !state.board.hasBuildingAt(c, row) && !state.board.isNoBuild(c, row)) ?? -1;
    } else {
      if (!enemy) continue;
      col = enemy.col; row = enemy.row;
    }
    if (col < 0) continue;
    return { kind: 'play', hp, name: card.id ?? card.name, card: toGlobal(core.handView.slotCenter(i)), target: toGlobal(core.layout.gridToScreen(col, row)) };
  }
  return { kind: 'idle', hp };
}, [ATTACK_LANES, PUSH_LANE]);

const deadline = Date.now() + MATCH_TIMEOUT_MS;
let lastHp = null;
for (;;) {
  const step = await nextPlay();
  if (step.hp && (!lastHp || step.hp.me !== lastHp.me || step.hp.foe !== lastHp.foe)) { ev('hp', step.hp); lastHp = step.hp; }
  if (step.kind === 'done' || Date.now() > deadline) break;
  if (step.kind === 'ended') {
    if (!events.some((e) => e.kind === 'ended')) ev('ended', { winner: step.winner, mine: step.mine });
    await wait(250); continue;
  }
  if (step.kind === 'idle') { await wait(300); continue; }
  // A visible drag: press on the card, glide to the cell, release.
  ev('play', { card: step.name });
  await page.mouse.move(step.card.x, step.card.y);
  await page.mouse.down();
  await wait(120);
  // Paced by hand: mouse.move's own `steps` all land within a frame or two, so on video the card
  // just teleports. ~0.6 s of glide lets the drag ghost and the placement highlight read.
  const N = 24;
  for (let k = 1; k <= N; k++) {
    const e = 1 - (1 - k / N) ** 2;   // ease-out
    await page.mouse.move(step.card.x + (step.target.x - step.card.x) * e, step.card.y + (step.target.y - step.card.y) * e);
    await wait(25);
  }
  await wait(200);
  await page.mouse.up();
  await wait(400);
}
ev('result');
await wait(4000);
await cdp.send('Page.stopScreencast');
await wait(300);

// ffmpeg concat list: each frame held until the next one arrived (screencast only emits on damage).
const lines = [];
for (let i = 0; i < frames.length; i++) {
  const d = i + 1 < frames.length ? frames[i + 1] - frames[i] : 0.1;
  lines.push(`file 'frames/${String(i).padStart(5, '0')}.jpg'`, `duration ${Math.max(d, 0.001).toFixed(4)}`);
}
lines.push(`file 'frames/${String(frames.length - 1).padStart(5, '0')}.jpg'`);
writeFileSync(`${OUT}/frames.txt`, lines.join('\n') + '\n');
// Frame-clock offset of the match clock: lets events.json times map onto the encoded video.
writeFileSync(`${OUT}/events.json`, JSON.stringify({ loginId, frameT0: frames[0], wallT0: t0, frames: frames.length, events }, null, 1));
const span = frames[frames.length - 1] - frames[0];
console.log(`frames=${frames.length} span=${span.toFixed(1)}s avgFps=${(frames.length / span).toFixed(1)} events=${events.length}`);
await browser.close();
// Exit 2 on a loss/draw so a wrapper can simply re-run: the practice AI's difficulty is a random
// 1-6 roll per match (nav/lobby.ts pickPracticeDifficulty), and a trailer needs the win.
const end = events.find((e) => e.kind === 'ended');
const won = !!end && end.winner === end.mine;
console.log(won ? 'WON' : 'NOT WON');
process.exit(won ? 0 : 2);
