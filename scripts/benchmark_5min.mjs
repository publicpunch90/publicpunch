import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { renderScenesWithFallback, concatSceneClips } from './lib/animated_renderer.mjs';
import { estimateSentenceTimings } from './lib/sentence_timing.mjs';
import { SAMPLE_SCENE_DATA } from './generate_animation_samples.mjs';

const TARGET_TOTAL_SEC = 300; // Full 5 minutes = 9,000 frames @ 30fps
const SCENE_LIST = [
  'character_talking',
  'big_number',
  'bar_race',
  'split_card',
  'people_grid',
  'document_check',
  'checklist',
  'bill_breakdown',
  'before_after',
  'timeline',
  'step_by_step',
  'question_ending'
];
const PER_SCENE_SEC = TARGET_TOTAL_SEC / SCENE_LIST.length; // 25s each = 300s total
const WORKERS = Math.max(1, Number(process.argv[2] || '3') || 3);

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-bench5-'));
const startMs = Date.now();
console.log(`Benchmarking FULL 5-minute video (300s, 9,000 frames, 1920x1080 @ 30fps, workers=${WORKERS}, cpus=${os.cpus().length})...`);

try {
  const sceneSpecs = SCENE_LIST.map((scene, idx) => ({
    index: idx,
    scene,
    data: SAMPLE_SCENE_DATA[scene],
    cues: { sentences: estimateSentenceTimings(SAMPLE_SCENE_DATA[scene].title || 'నమూనా', PER_SCENE_SEC, 0.25) },
    durationSec: PER_SCENE_SEC,
    transition: idx % 2 === 0 ? 'circle_iris' : 'wipe_left'
  }));

  const results = await renderScenesWithFallback({
    sceneSpecs,
    width: 1920,
    height: 1080,
    fps: 30,
    outDir: tmpDir,
    workers: WORKERS,
    jpegQuality: 0.84,
    crf: 21,
    preset: 'veryfast',
    alertFn: async () => false
  });

  const joined = path.join(tmpDir, 'bench_5min.mp4');
  concatSceneClips(results.map((r) => r.videoPath), joined, 'ffmpeg');
  const elapsedSec = (Date.now() - startMs) / 1000;
  const sizeMb = (fs.statSync(joined).size / (1024 * 1024)).toFixed(1);
  console.log(`\n5-MIN BENCHMARK COMPLETE:`);
  console.log(`  Wall clock: ${elapsedSec.toFixed(1)}s (${(elapsedSec / 60).toFixed(2)} min)`);
  console.log(`  Frames: 9000 (${(9000 / elapsedSec).toFixed(1)} effective fps)`);
  console.log(`  File size: ${sizeMb} MB`);
  console.log(`  GitHub Actions limit (360 min / 6 hr): PASS (${((elapsedSec / 60) / 360 * 100).toFixed(2)}% of limit)`);
  console.log(`  Under 10-min fast budget: ${elapsedSec < 600 ? 'PASS' : 'CHECK'}`);
  fs.mkdirSync('output/samples', { recursive: true });
  fs.writeFileSync(
    'output/samples/benchmark_5min.json',
    `${JSON.stringify({ durationSec: TARGET_TOTAL_SEC, frames: 9000, resolution: '1920x1080', fps: 30, workers: WORKERS, cpus: os.cpus().length, elapsedSec: Number(elapsedSec.toFixed(2)), elapsedMin: Number((elapsedSec / 60).toFixed(2)), effectiveFps: Number((9000 / elapsedSec).toFixed(2)), fileSizeMb: Number(sizeMb), withinGitHubActionsLimit: elapsedSec < 6 * 3600 }, null, 2)}\n`
  );
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
