// Cut a capture-trailer.mjs recording into the itch.io trailer (MP4) and GIF cover.
//
// Run:  node art/scripts/encode-trailer.mjs <recDir> <outDir> <mp4Segments> [gifSegments]
//   segments are "start-end" pairs in seconds of the recording, comma-separated, e.g.
//   "6.5-13.5,59-66,77.5-90". Pick them from a contact sheet of <recDir>/full.mp4: events.json times
//   are wall-clock and drift behind the resampled video (~7% over a 3 min match), so only use them to
//   find the neighbourhood.
//   gifSegments defaults to mp4Segments; keep the GIF total short (~12-15 s) to stay under 3 MB.
// Out:  <recDir>/full.mp4                    whole match at constant 30 fps (intermediate)
//       <outDir>/trailer_1280x720.mp4        H.264, 30 fps, no audio, hard cuts
//       <outDir>/itch_cover_630x500.gif      cropped to the board, 10 fps, 64-colour palette
//
// Hard cuts only, no fades or flashes: itch covers autoplay, and a GIF must not strobe.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';

const [REC, OUT, MP4_SEGS, GIF_SEGS] = process.argv.slice(2);
if (!REC || !OUT || !MP4_SEGS) { console.error('usage: node encode-trailer.mjs <recDir> <outDir> <mp4Segments> [gifSegments]'); process.exit(1); }
mkdirSync(OUT, { recursive: true });
const ff = (...args) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
const parse = (s) => s.split(',').map((p) => p.split('-').map(Number));

// 1. Screencast frames arrive at a variable rate (only on repaint); resample to constant 30 fps.
const full = `${REC}/full.mp4`;
if (!existsSync(full)) {
  ff('-f', 'concat', '-safe', '0', '-i', `${REC}/frames.txt`, '-vf', 'fps=30',
    '-c:v', 'libx264', '-crf', '12', '-preset', 'medium', '-pix_fmt', 'yuv420p', full);
}

// trim+concat filter over one input, segments joined by hard cuts.
const cutGraph = (segs, post) => {
  const parts = segs.map(([a, b], i) => `[0:v]trim=${a}:${b},setpts=PTS-STARTPTS[s${i}]`);
  const ins = segs.map((_, i) => `[s${i}]`).join('');
  return `${parts.join(';')};${ins}concat=n=${segs.length}:v=1:a=0,${post}`;
};

// 2. Trailer: 1280x720 straight from the capture viewport.
const mp4 = `${OUT}/trailer_1280x720.mp4`;
ff('-i', full, '-filter_complex', cutGraph(parse(MP4_SEGS), 'fps=30,format=yuv420p[v]'), '-map', '[v]',
  '-c:v', 'libx264', '-crf', '18', '-preset', 'slow', '-profile:v', 'high', '-movflags', '+faststart', '-an', mp4);

// 3. GIF: crop the 880 px around the board (x 200-1080; the side doodle margins are dead space at
// this size) to the 630:500 aspect from the top, so HUD hearts, the board and the hand all stay in.
// No dithering: on the paper texture it is per-frame noise that costs ~25% of the file for nothing;
// 10 fps + 64 colours keeps a ~13 s busy battle near 2.9 MB (12 fps / 128 colours / bayer was 4.2).
const gif = `${OUT}/itch_cover_630x500.gif`;
const crop = 'crop=880:698:200:0,scale=630:500:flags=lanczos,fps=10';
ff('-i', full, '-filter_complex',
  cutGraph(parse(GIF_SEGS ?? MP4_SEGS), `${crop},split[a][b];[a]palettegen=max_colors=64:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle[v]`),
  '-map', '[v]', '-loop', '0', gif);

for (const f of [mp4, gif]) console.log(f, (statSync(f).size / 1e6).toFixed(2), 'MB');
