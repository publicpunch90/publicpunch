// Temporary, branch only: check that every cut voice clip says its own scene's words.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const id = fs.readdirSync('output/queue').find((d) => d.startsWith('long_'));
const dir = path.join('output/queue', id, 'tts');
const ep = JSON.parse(fs.readFileSync(path.join('output/queue', id, 'episode.json'), 'utf-8'));
const norm = (s) => String(s).replace(/[^\p{L}\p{M}\p{N}]/gu, '');
const grams = (s) => { const t = norm(s); const o = new Set(); for (let i = 0; i < t.length - 1; i++) o.add(t.slice(i, i + 2)); return o; };
const sim = (a, b) => { const x = grams(a), y = grams(b); let n = 0; for (const g of x) if (y.has(g)) n++; return (2 * n) / (x.size + y.size || 1); };
const all = ep.chapters.map((c, i) => ({ i, text: c.narration, file: path.join(dir, `line_ch_${i}_s_0.wav`) }));
let bad = 0;
for (let k = 0; k < all.length; k += 9) {
  const part = all.slice(k, k + 9);
  const parts = [{ text: `You get ${part.length} short Telugu audio clips in order. Transcribe each clip exactly as spoken, complete from its first to its last word, in Telugu script (numbers as digits). Return only a JSON array of ${part.length} strings.` }];
  for (const p of part) {
    const mp3 = p.file.replace('.wav', '.mp3');
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', p.file, '-b:a', '40k', mp3]);
    parts.push({ inlineData: { mimeType: 'audio/mpeg', data: fs.readFileSync(mp3).toString('base64') } });
  }
  let out = null;
  for (const model of ['gemini-3.5-flash', 'gemini-3.5-flash-lite']) {
    for (let a = 0; a < 3 && !out; a++) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY.trim() }, body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0 } }) });
      if (r.ok) { try { out = JSON.parse((await r.json()).candidates[0].content.parts.map((x) => x.text || '').join('')); } catch (e) { console.log('parse', e.message); } }
      else { console.log(model, r.status, (await r.text()).slice(0, 200)); await new Promise((s) => setTimeout(s, 20000)); }
    }
    if (out) break;
  }
  if (!out) { console.log('VERIFY could not transcribe', k); bad++; continue; }
  part.forEach((p, j) => {
    const s = sim(p.text, out[j] || '');
    if (s < 0.6) bad++;
    console.log(`VERIFY ${p.i} ${s.toFixed(2)}${s < 0.6 ? ' LOW' : ''}\n   script: ${p.text.slice(0, 45)} ... ${p.text.slice(-45)}\n   heard:  ${String(out[j]).slice(0, 45)} ... ${String(out[j]).slice(-45)}`);
  });
}
console.log(`VERIFY done, ${bad} problem(s)`);
