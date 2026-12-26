import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pcmToWav, rateLimitWaitMs, styleForExpression, synthesizeGeminiLine } from '../scripts/lib/gemini_tts.mjs';

const audio = (sec = 1) => ({
  ok: true,
  status: 200,
  json: async () => ({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/wav', data: pcmToWav(Buffer.alloc(48000 * sec)).toString('base64') } }] } }] })
});
const failure = (status, details = []) => ({ ok: false, status, json: async () => ({ error: { message: 'nope', details } }) });

async function run(responses, extra = {}) {
  const bodies = [];
  const waits = [];
  const wav = await synthesizeGeminiLine('ఒరేయ్ దొంగ పోలీసూ!', {
    apiKey: 'secret-key',
    voiceName: 'Aoede',
    fetchFn: async (url, opts) => {
      assert.ok(!url.includes('secret-key'));
      bodies.push(JSON.parse(opts.body));
      return responses[Math.min(bodies.length, responses.length) - 1];
    },
    sleep: async (ms) => waits.push(ms),
    log: () => {},
    ...extra
  });
  return { wav, bodies, waits };
}

test('rate limit waits as Google asks, then succeeds with the natural voice', async () => {
  const r = await run([failure(429, [{ retryDelay: '20s' }]), audio()]);
  assert.ok(r.wav);
  assert.deepEqual(r.waits, [21000]);
});

test('daily quota stops at once instead of waiting', async () => {
  const daily = [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }, { retryDelay: '30s' }];
  assert.equal(rateLimitWaitMs({ error: { details: daily } }), null);
  const r = await run([failure(429, daily)]);
  assert.equal(r.wav, null);
  assert.equal(r.bodies.length, 1);
});

test('style is metadata, never spoken text, and is dropped if the API rejects it', async () => {
  const style = styleForExpression('angry');
  const r = await run([failure(400), audio()], { style });
  assert.ok(r.wav);
  assert.deepEqual(r.bodies[0].contents[0].parts[0], { text: 'ఒరేయ్ దొంగ పోలీసూ!', speech_metadata: { style } });
  assert.deepEqual(r.bodies[1].contents[0].parts[0], { text: 'ఒరేయ్ దొంగ పోలీసూ!' });
});

test('gives up after the attempt limit and rejects looped audio', async () => {
  assert.equal((await run([failure(503)], { maxAttempts: 3 })).bodies.length, 3);
  assert.equal((await run([audio(60)], { maxAttempts: 2 })).wav, null);
});

test('every Avva expression has a style and the robotic voice is opt-in only', () => {
  const cfg = JSON.parse(fs.readFileSync('config/avva_config.json', 'utf-8'));
  for (const e of cfg.expressions) assert.ok(styleForExpression(e), `no style for "${e}"`);
  assert.match(fs.readFileSync('scripts/render_long_video.mjs', 'utf-8'), /ALLOW_ROBOT_VOICE === 'true'/);
});
