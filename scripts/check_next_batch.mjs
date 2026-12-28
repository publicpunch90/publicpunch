// Temporary: reads the sources and runs the AI fact check for new scripts. Publishes nothing.
import fs from 'node:fs';
import { verifyClaimSources, runAiFactCheck } from './lib/script_queue.mjs';
const only = (process.env.ONLY || 'sagar,13_,16_,17_').split(',').filter(Boolean);
const files = fs.readdirSync('content/ready').filter((f) => /^(1[1-7]_|12_sagar)/.test(f)).filter((f) => !only.length || only.some((o) => f.includes(o)));
await Promise.all(files.map(async (f) => {
  const s = JSON.parse(fs.readFileSync(`content/ready/${f}`, 'utf-8'));
  const out = [`\n### ${s.id}`];
  const bad = [];
  for (const c of s.claims) {
    const r = await verifyClaimSources(c.type === 'derived' ? s.claims.filter((x) => x === c || x.type !== 'derived') : [c], { assumptions: s.assumptions || [] });
    if (!r.ok) { bad.push(c); out.push(`FAIL ${c.text} || ${r.reason}`); }
  }
  const all = await verifyClaimSources(s.claims, { assumptions: s.assumptions || [] });
  out.push(`sources ok=${all.ok}`);
  if (all.ok || bad.length < 4) {
    let a;
    for (let i = 0; i < 3; i++) { a = await runAiFactCheck(s, all.fetchedSources || []); if (!a.retryable) break; await new Promise((r) => setTimeout(r, 8000)); }
    out.push(`AI ok=${a.ok} ${a.verdict || ''} ${a.reason || ''} ${JSON.stringify(a.issues || [])}`);
  }
  console.log(out.join('\n'));
}));
