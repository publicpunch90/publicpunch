// Temporary: one test line in the narrator's voice, to hear how pauses are read. Publishes nothing.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
const key = process.env.GEMINI_API_KEY, base = 'https://generativelanguage.googleapis.com/v1beta', H = { 'Content-Type': 'application/json', 'x-goog-api-key': key };
spawnSync('sudo', ['apt-get', 'install', '-y', '-qq', 'ffmpeg'], { stdio: 'ignore' });
await Promise.all(['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'].map(async (model) => {
  const id = /lite/.test(model) ? 'lite_Alnilam' : 'flash_Alnilam';
  const res = await fetch(`${base}/models/${model}:generateContent`, { method: 'POST', headers: H, body: JSON.stringify({ contents: [{ parts: [{ text: 'మూడు. పేరున్న బ్రాండ్ల ధర తగ్గించారు. 972 కోట్లు తగ్గాయి. <short pause> అయినా, ఇంత వచ్చింది!', speech_metadata: { style: 'powerful, intense, punchy' } }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Alnilam' } } } } }) });
  const body = await res.json().catch(() => ({}));
  const d = body?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!d) return console.log(`### ${id} HTTP ${res.status} ${JSON.stringify(body).slice(0, 900)}`);
  fs.writeFileSync(`${id}.wav`, Buffer.from(d.inlineData.data, 'base64'));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${id}.wav`, '-b:a', '64k', `${id}.mp3`]);
  const data = fs.readFileSync(`${id}.mp3`).toString('base64');
  for (const m of ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']) {
    const r = await fetch(`${base}/models/${m}:generateContent`, { method: 'POST', headers: H, body: JSON.stringify({ contents: [{ parts: [{ text: 'Transcribe exactly every word you hear, Telugu in Telugu script, English words in English.' }, { inlineData: { mimeType: 'audio/mpeg', data } }] }], generationConfig: { temperature: 0 } }) });
    if (r.ok) { console.log(`### ${id} ${m} ${(await r.json()).candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').replace(/\s+/g, ' ')}`); break; }
  }
  for (let i = 0; i < data.length; i += 8000) console.log(`@@${id}|${data.slice(i, i + 8000)}`);
}));
