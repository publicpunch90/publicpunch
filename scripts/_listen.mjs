// Temporary: transcribe the highway Short's cached voice clips.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { getVoiceCacheKey } from './lib/voice_engine.mjs';
import { resolveSpeakerVoice } from './lib/avva_lekka.mjs';
import { groupSentencesForSpeech, splitTeluguSentences } from './lib/sentence_timing.mjs';
const s = JSON.parse(fs.readFileSync('content/queue/01_highway.json', 'utf-8'));
const cfg = resolveSpeakerVoice('narrator', { avvaVoiceAvailable: false });
for (const d of s.dialogue.filter((x) => x.speaker === 'narrator')) for (const text of groupSentencesForSpeech(splitTeluguSentences(d.line))) {
  const f = `output/tts_cache/${getVoiceCacheKey({ engine: 'gemini-3.8-flash-lite-tts', voice: `narrator:${cfg.geminiVoice}/${cfg.edgeVoice}`, text })}.wav`;
  if (!fs.existsSync(f)) { console.log('HEARD missing', text.slice(0, 40)); continue; }
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', f, '-b:a', '64k', '/tmp/a.mp3']);
  for (const model of ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY.trim() }, body: JSON.stringify({ contents: [{ parts: [{ text: 'Transcribe this Telugu audio word for word in Telugu script. Write every number in Telugu words exactly as spoken, not digits, and be exact about units such as మీటరు or కిలోమీటరు and లక్షలు or కోట్లు.' }, { inlineData: { mimeType: 'audio/mpeg', data: fs.readFileSync('/tmp/a.mp3').toString('base64') } }] }], generationConfig: { temperature: 0 } }) });
    console.log('HEARD', model, r.status, r.ok ? (await r.json()).candidates[0].content.parts.map((x) => x.text).join('').replace(/\s+/g, ' ') : '');
  }
}
