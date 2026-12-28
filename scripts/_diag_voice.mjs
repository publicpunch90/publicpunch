// Temporary, branch only: cut the cached voice parts and remember the cuts.
import fs from 'node:fs';
import path from 'node:path';
import { planVoiceBatches, splitBatchClip, BATCH_BREAK } from './lib/voice_batches.mjs';
import { groupSentencesForSpeech, splitTeluguSentences } from './lib/sentence_timing.mjs';
import { getVoiceCacheKey } from './lib/voice_engine.mjs';
import { resolveSpeakerVoice } from './lib/avva_lekka.mjs';
const s = JSON.parse(fs.readFileSync('content/queue/11_mirchi_long.json', 'utf-8'));
const lines = s.scenes.flatMap((x, i) => groupSentencesForSpeech(splitTeluguSentences(x.narration)).map((text, j) => ({ key: `ch_${i}_s_${j}`, text })));
const cfg = resolveSpeakerVoice('narrator', { avvaVoiceAvailable: false });
const batches = planVoiceBatches(lines);
for (let i = 0; i < batches.length; i++) {
  const b = batches[i];
  const f = path.join('output/tts_cache', `${getVoiceCacheKey({ engine: 'gemini-3.8-flash-tts', voice: `narrator:${cfg.geminiVoice}/${cfg.edgeVoice}`, text: b.map((l) => l.text).join(BATCH_BREAK) })}.wav`);
  const parts = await splitBatchClip(f, b, { outDir: '/tmp', cacheDir: 'output/tts_cache', apiKey: process.env.GEMINI_API_KEY.trim() });
  console.log(`RESULT ${i} ${parts ? parts.map((p) => `${p.durationSec.toFixed(1)}s/${p.text.length}`).join(' ') : 'FAILED'}`);
}
