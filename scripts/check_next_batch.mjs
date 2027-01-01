// Temporary: cuts the stored voice of the next long video into scenes. Makes no voice and publishes nothing.
import fs from 'node:fs';
import { buildEpisodeFromQueuedScript } from './lib/script_queue.mjs';
import { BATCH_BREAK, planVoiceBatches, splitBatchClip } from './lib/voice_batches.mjs';
import { resolveSpeakerVoice } from './lib/avva_lekka.mjs';
import { getVoiceCacheKey } from './lib/voice_engine.mjs';
const f = fs.readdirSync('content/ready').find((x) => /sagar/.test(x));
const e = buildEpisodeFromQueuedScript(JSON.parse(fs.readFileSync(`content/ready/${f}`)), {});
const v = resolveSpeakerVoice('narrator');
const lines = e.chapters.map((c, i) => ({ key: `ch_${i}_s_0`, text: c.narration }));
fs.mkdirSync('output/cuttest', { recursive: true });
for (const [i, b] of planVoiceBatches(lines).entries()) {
  const key = getVoiceCacheKey({ engine: 'gemini-3.8-flash-tts', voice: `narrator:${v.geminiVoice}/${v.edgeVoice}`, rate: v.style, text: b.map((l) => l.text).join(BATCH_BREAK) });
  const wav = `output/tts_cache/${key}.wav`;
  if (!fs.existsSync(wav)) { console.log(`### part ${i + 1} not stored`); continue; }
  const parts = await splitBatchClip(wav, b, { outDir: 'output/cuttest', cacheDir: 'output/tts_cache', apiKey: process.env.GEMINI_API_KEY });
  console.log(`### part ${i + 1} ${parts ? `ok ${parts.map((p) => p.durationSec.toFixed(1)).join(' ')}` : 'FAILED'}`);
}
