/** Make the voices of the next videos before their posting day, within the free daily voice limit. Posts nothing. */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { MY_VIEWS_PATH, QUEUE_DIR, QUEUE_STATE_PATH, buildEpisodeFromQueuedScript, getEligibleCandidates, loadQueueState, resolveMyView } from './lib/script_queue.mjs';
import { collectScripts, engineBlocks, voiceOrder } from './lib/growth.mjs';
import { loadProfile } from '../engine/lib/profile.mjs';

const profile = loadProfile();
const { scripts } = collectScripts(profile, { queueDir: path.resolve(QUEUE_DIR), readyDir: path.resolve('content/ready') });
const state = loadQueueState(path.resolve(QUEUE_STATE_PATH));
const next = (type, requiredPlatforms) => getEligibleCandidates(scripts, state, { type, requiredPlatforms, news: profile.news }).filter((s) => !engineBlocks(s, profile, scripts).length);
const order = voiceOrder(next('short', ['telegram_reel', 'instagram_reel', 'youtube_short']), next('long', ['youtube_long']));

let missing = 0;
for (const script of order) {
  const outDir = path.resolve('output/voices', script.id.replace(/[^a-zA-Z0-9._-]/g, '_'));
  fs.mkdirSync(outDir, { recursive: true });
  const episodePath = path.join(outDir, 'episode.json');
  const myView = resolveMyView(script.id, { topic: script.topic || script.series || '', myViewsPath: path.resolve(MY_VIEWS_PATH) });
  fs.writeFileSync(episodePath, JSON.stringify(buildEpisodeFromQueuedScript(script, { myView }), null, 2));
  console.log(`\nVoices for ${script.id}`);
  const { status } = spawnSync('node', [
    'scripts/render_long_video.mjs', '--voices-only', '--episode', episodePath, '--out-dir', outDir,
    '--out-video', path.join(outDir, 'video.mp4'), '--out-thumb', path.join(outDir, 'thumbnail.png'), '--chapters-out', path.join(outDir, 'chapters.json'),
    '--size', script.type === 'long' ? '1920x1080' : '1080x1920'
  ], { stdio: 'inherit' });
  console.log(status === 0 ? `READY ${script.id}` : `NOT YET ${script.id}`);
  // Two in a row means the daily limit is used up. Finished clips are kept, so the next run continues from here.
  missing = status === 0 ? 0 : missing + 1;
  if (missing === 2) break;
}
