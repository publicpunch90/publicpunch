// Temporary, branch only: where does each line start in each cached voice part?
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { planVoiceBatches, findPauses, pickCuts, BATCH_BREAK } from './lib/voice_batches.mjs';
import { probeDurationWithFfprobe, groupSentencesForSpeech, splitTeluguSentences } from './lib/sentence_timing.mjs';
import { getVoiceCacheKey } from './lib/voice_engine.mjs';
import { resolveSpeakerVoice } from './lib/avva_lekka.mjs';
const s = JSON.parse(fs.readFileSync('content/queue/11_mirchi_long.json', 'utf-8'));
const lines = s.scenes.flatMap((x, i) => groupSentencesForSpeech(splitTeluguSentences(x.narration)).map((text, j) => ({ key: `ch_${i}_s_${j}`, text })));
const cfg = resolveSpeakerVoice('narrator', { avvaVoiceAvailable: false });
async function ask(parts) {
  for (const model of ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']) {
    for (let a = 0; a < 2; a++) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY.trim() }, body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0 } }) }).catch((e) => ({ ok: false, status: e.message, text: async () => '' }));
      if (r.ok) { try { return [model, JSON.parse((await r.json()).candidates[0].content.parts.map((x) => x.text || '').join(''))]; } catch (e) { console.log('parse', e.message); } }
      else { console.log(model, r.status, (await r.text()).slice(0, 120).replace(/\s+/g, ' ')); await new Promise((q) => setTimeout(q, 5000)); }
    }
  }
  return ['none', null];
}
const mp3 = (args, out) => { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args, '-b:a', '48k', out]); return { inlineData: { mimeType: 'audio/mpeg', data: fs.readFileSync(out).toString('base64') } }; };
await Promise.all(planVoiceBatches(lines).map(async (b, i) => {
  const text = b.map((l) => l.text).join(BATCH_BREAK);
  const f = path.join('output/tts_cache', `${getVoiceCacheKey({ engine: 'gemini-3.8-flash-tts', voice: `narrator:${cfg.geminiVoice}/${cfg.edgeVoice}`, text })}.wav`);
  const dur = probeDurationWithFfprobe(f);
  const pauses = findPauses(f).filter((p) => p.start > 0.5 && p.end < dur - 0.5);
  const cuts = pickCuts(b.map((l) => splitTeluguSentences(l.text)), pauses, dur);
  const [m1, times] = await ask([{ text: `The Telugu audio (${dur.toFixed(1)} seconds) reads these ${b.length} paragraphs in order. For each paragraph give the time in seconds, with one decimal, at which its first word starts. Return only a JSON array of ${b.length} numbers.\n\n${b.map((l, k) => `${k + 1}. ${l.text}`).join('\n\n')}` }, mp3(['-i', f], `/tmp/b${i}.mp3`)]);
  console.log(`DIAG times ${i} dur ${dur.toFixed(1)} cuts ${cuts?.map((c) => c.toFixed(1)).join(' ')} | heard(${m1}) ${JSON.stringify(times)}`);
  if (!cuts) return;
  // What is said in the 5 seconds before and after each cut?
  const clips = cuts.flatMap((c, k) => [mp3(['-ss', String(Math.max(0, c - 4)), '-to', String(c), '-i', f], `/tmp/c${i}_${k}a.mp3`), mp3(['-ss', String(c), '-to', String(c + 4), '-i', f], `/tmp/c${i}_${k}b.mp3`)]);
  const [m2, said] = await ask([{ text: `You get ${clips.length} short Telugu clips in order. Transcribe each one exactly in Telugu script. Return only a JSON array of ${clips.length} strings.` }, ...clips]);
  cuts.forEach((c, k) => console.log(`DIAG cut ${i}.${k} at ${c.toFixed(1)} (${m2})\n DIAG  want ...${b[k].text.slice(-50)} || ${b[k + 1].text.slice(0, 50)}...\n DIAG  said ...${String(said?.[2 * k]).slice(-50)} || ${String(said?.[2 * k + 1]).slice(0, 50)}`));
}));
