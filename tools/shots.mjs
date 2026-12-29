/* ---------------------------------------------------------------------------
   tools/shots.mjs — the three comparison stills, from the repo, in one command

     node tools/shots.mjs                # start, 8 s and 16 s, 1280×720
     node tools/shots.mjs 8s             # just one of them
     W=1920 H=1080 node tools/shots.mjs  # any size

   What it does, and why it is not a browser screenshot:

     1. extracts the module script from index.html (tools/extract.mjs),
     2. boots it in jsdom with a software canvas, so the procedural textures
        are really painted,
     3. calls GAME.applyShot('start' | '8s' | '16s') — the same entry point
        the page's ?shot= URL uses — which seats her and Ren at the recorded
        distances, snaps the chase camera, paints the HUD numbers and freezes
        the simulation,
     4. rasterises the scene with tools/still.mjs and writes a PNG.

   No GPU, no browser, no wall clock: two runs of the same commit produce
   byte-identical files, which is the point of a comparison still.

   Requires the two dev dependencies in tools/package.json:
     cd tools && npm install
   ------------------------------------------------------------------------- */
import { spawnSync } from 'child_process';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const W = process.env.W || '1280';
const H = process.env.H || '720';
const wanted = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const keys = wanted.length ? wanted : ['start', '8s', '16s'];

const build = path.join(here, '.build', 'game.mjs');
fs.mkdirSync(path.join(repo, 'screens'), { recursive: true });

const ex = spawnSync(process.execPath, [path.join(here, 'extract.mjs'), build], { encoding: 'utf8' });
process.stdout.write(ex.stdout || '');
if (ex.status !== 0) { process.stderr.write(ex.stderr || ''); process.exit(ex.status || 1); }

let failed = 0;
for (const key of keys) {
  const out = path.join(repo, 'screens', `shot_${key}.png`);
  const t0 = Date.now();
  const run = spawnSync(process.execPath, [path.join(here, 'still.mjs')], {
    cwd: here,
    encoding: 'utf8',
    env: { ...process.env, W, H, SHOT: key, OUT: out, GAME_MODULE: build }
  });
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  if (run.status !== 0) {
    failed++;
    console.error(`  ${key}: FAILED\n${(run.stderr || '').split('\n').slice(-6).join('\n')}`);
  } else {
    const px = fs.statSync(out).size;
    console.log(`  ${key.padEnd(5)} ${W}×${H}  ${secs}s  ${path.relative(repo, out)}  ${(px / 1024).toFixed(0)} KB`);
  }
}
process.exit(failed ? 1 : 0);
