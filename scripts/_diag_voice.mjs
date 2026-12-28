// Temporary, branch only: print the pauses in each cached voice part.
import fs from 'node:fs';
import path from 'node:path';
import { planVoiceBatches, findPauses, BATCH_BREAK } from './lib/voice_batches.mjs';
import { probeDurationWithFfprobe, groupSentencesForSpeech, splitTeluguSentences } from './lib/sentence_timing.mjs';
import { getVoiceCacheKey } from './lib/voice_engine.mjs';
import { resolveSpeakerVoice } from './lib/avva_lekka.mjs';
const s = JSON.parse(fs.readFileSync('content/queue/11_mirchi_long.json', 'utf-8'));
const lines = s.scenes.flatMap((x, i) => groupSentencesForSpeech(splitTeluguSentences(x.narration)).map((text, j) => ({ key: `ch_${i}_s_${j}`, text })));
const cfg = resolveSpeakerVoice('narrator', { avvaVoiceAvailable: false });
planVoiceBatches(lines).forEach((b, i) => {
  const text = b.map((l) => l.text).join(BATCH_BREAK);
  for (const engine of ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts']) {
    const f = path.join('output/tts_cache', `${getVoiceCacheKey({ engine, voice: `narrator:${cfg.geminiVoice}/${cfg.edgeVoice}`, text })}.wav`);
    if (!fs.existsSync(f)) continue;
    console.log(`DIAG ${JSON.stringify({ i, engine, dur: probeDurationWithFfprobe(f), lengths: b.map((l) => l.text.length), p38: findPauses(f).map((p) => [p.start, p.end]), p30: findPauses(f, { noiseDb: -30, minSec: 0.3 }).map((p) => [p.start, p.end]) })}`);
  }
});
console.log('DIAG files', fs.readdirSync('output/tts_cache').length);
