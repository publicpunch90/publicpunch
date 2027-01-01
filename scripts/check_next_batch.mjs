// Temporary: lists the voice models this key can use and makes short test samples. Publishes nothing.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const key = process.env.GEMINI_API_KEY;
const base = 'https://generativelanguage.googleapis.com/v1beta';
const r = await fetch(`${base}/models?pageSize=1000`, { headers: { 'x-goog-api-key': key } }).then((x) => x.json());
const tts = (r.models || []).map((m) => m.name.replace('models/', '')).filter((n) => /tts/.test(n));
console.log('### models', tts.join(', '));
const text = 'ఒకటి. ఏడాదికి ఎంత? దాదాపు 29 వేల కోట్లు! తాగేది ఒక్కడు. కట్టేది, ఇల్లంతా!';
const style = 'powerful, intense, punchy';
await Promise.all(tts.map(async (model) => {
  const old = !/3\.8/.test(model);
  const part = old ? { text: `Say in a powerful, intense, punchy voice, hitting the key words hard:\n${text}` } : { text, speech_metadata: { style } };
  const res = await fetch(`${base}/models/${model}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ contents: [{ parts: [part] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Orus' } } } } }) });
  const body = await res.json().catch(() => ({}));
  const d = body?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  console.log('### try', model, res.status, d ? `${d.inlineData.mimeType} ${d.inlineData.data.length}` : String(body?.error?.message || '').slice(0, 250).replace(/\n/g, ' '));
}));
