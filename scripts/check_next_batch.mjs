// Temporary: makes short voice samples to compare deliveries. Publishes nothing.
import fs from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
const key = process.env.GEMINI_API_KEY;
const base = 'https://generativelanguage.googleapis.com/v1beta';
const H = { 'Content-Type': 'application/json', 'x-goog-api-key': key };
spawnSync('sudo', ['apt-get', 'install', '-y', '-qq', 'ffmpeg'], { stdio: 'ignore' });
const plain = 'నిమిషానికి ఐదున్నర లక్షలు! ఏపీలో మందు నుంచి, ప్రభుత్వానికి వచ్చే డబ్బు ఇది. ఒకటి. ఏడాదికి ఎంత? దాదాపు 29 వేల కోట్లు! మూడు. పేరున్న బ్రాండ్ల ధర తగ్గించారు. 972 కోట్లు తగ్గాయి. అయినా, ఇంత వచ్చింది!';
const text = 'నిమిషానికి.. ఐదున్నర లక్షలు! ఏపీలో మందు నుంచి, ప్రభుత్వానికి వచ్చే డబ్బు ఇది. ఒకటి. ఏడాదికి ఎంత? <short pause> దాదాపు 29 వేల కోట్లు! మూడు. పేరున్న బ్రాండ్ల ధర తగ్గించారు. 972 కోట్లు తగ్గాయి. <short pause> అయినా.. ఇంత వచ్చింది!';
const A = 'powerful, intense, punchy', B = 'commanding and dramatic, stressing key words hard';
const F = 'gemini-3.1-flash-tts-preview', L = 'gemini-2.5-flash-preview-tts';
const P = 'Read this Telugu line like a commanding news host: powerful, dramatic, hitting the key words hard, with a pause before the punch. Natural speed, not fast.';
const V = ['Orus', 'Alnilam', 'Fenrir', 'Algenib', 'Charon', 'Achird'];
const jobs = [F, L].flatMap((m) => [...V.map((v) => [m, v, text, A]), [m, 'Achird', plain, '']]);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const done = [];
await Promise.all([F, L].map(async (m) => {
  let n = 0;
  for (const [model, voiceName, t, style] of jobs.filter((j) => j[0] === m)) {
    if (n && n % 3 === 0) await wait(61000);
    n++;
    const id = `${m === F ? 'F' : 'L'}_${voiceName}_${style === A ? 'A' : style === B ? 'B' : 'now'}`;
    const res = await fetch(`${base}/models/${model}:generateContent`, { method: 'POST', headers: H, body: JSON.stringify({ contents: [{ parts: [{ text: style ? `${P}\n\n${t.replace(/<short pause>/g, '...')}` : t }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } } } }) });
    const body = await res.json().catch(() => ({}));
    const d = body?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
    if (!d) { console.log(`### ${id} HTTP ${res.status} ${String(body?.error?.message || '').slice(0, 120).replace(/\n/g, ' ')}`); if (res.status === 429) break; continue; }
    const wav = /wav/i.test(d.inlineData.mimeType);
    fs.writeFileSync(`${id}.wav`, Buffer.from(d.inlineData.data, 'base64'));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...(wav ? [] : ['-f', 's16le', '-ar', '24000', '-ac', '1']), '-i', `${id}.wav`, '-b:a', '64k', `${id}.mp3`]);
    done.push(id);
  }
}));
await Promise.all(done.map(async (id) => {
  const data = fs.readFileSync(`${id}.mp3`).toString('base64');
  let out = '';
  for (const model of ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash']) {
    const r = await fetch(`${base}/models/${model}:generateContent`, { method: 'POST', headers: H, body: JSON.stringify({ contents: [{ parts: [{ text: 'You direct voice-overs for a punchy Telugu news channel whose host speaks with power, stress and dramatic pauses. Listen. Return JSON: {"transcript": Telugu words you hear exactly, including any English words read aloud, "power_1_10": n, "stress_on_key_words_1_10": n, "dramatic_pauses_1_10": n, "natural_1_10": n, "note": one short sentence}. Be strict.' }, { inlineData: { mimeType: 'audio/mpeg', data } }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0 } }) });
    if (r.ok) { out = (await r.json()).candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').replace(/\s+/g, ' '); out = `${model} ${out}`; break; }
    await wait(3000);
  }
  console.log(`### ${id} ${out}`);
}));
for (const id of done) { const b = fs.readFileSync(`${id}.mp3`).toString('base64'); for (let i = 0; i < b.length; i += 8000) console.log(`@@${id}|${b.slice(i, i + 8000)}`); }
