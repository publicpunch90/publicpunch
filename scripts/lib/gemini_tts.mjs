/** Natural Telugu speech via Gemini TTS. Style travels as metadata, so it is never read aloud. */

export const GEMINI_TTS_PRIMARY = 'gemini-3.8-flash-tts';
export const GEMINI_TTS_BACKUP = 'gemini-3.8-flash-lite-tts';

/**
 * Free-tier quota is counted per model (3 a minute, 10 a day), so each speaker gets their own model
 * and borrows the other one only as a backup.
 */
export function ttsModelsForSpeaker(speaker = 'narrator') {
  return speaker === 'avva'
    ? { primary: GEMINI_TTS_PRIMARY, backup: GEMINI_TTS_BACKUP }
    : { primary: GEMINI_TTS_BACKUP, backup: GEMINI_TTS_PRIMARY };
}

/** Wait before a request that would break the per-minute limit; rejected requests may also use up quota. */
export function createRateLimiter({
  perMinute = Number(process.env.GEMINI_TTS_RPM) || 3,
  now = Date.now,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
} = {}) {
  const sent = new Map();
  return async (model) => {
    const times = sent.get(model) || [];
    if (times.length >= perMinute) {
      const waitMs = times[times.length - perMinute] + 61000 - now();
      if (waitMs > 0) await sleep(waitMs);
    }
    times.push(now());
    sent.set(model, times.slice(-perMinute));
  };
}

const EXPRESSION_STYLES = {
  doubtful: 'puzzled, conversational',
  laughing: 'amused, laughing',
  shocked: 'shocked, conversational',
  angry: 'annoyed, scolding',
  proud: 'warm, confident',
  worried: 'worried, gentle',
  sad: 'sad, gentle'
};

/** Short delivery cue for a line. Google advises short styles; long ones make the voice drift. */
export function styleForExpression(expression = '') {
  return EXPRESSION_STYLES[String(expression || '').trim().toLowerCase()] || '';
}

/**
 * Hold a breath before the last sentence of a line: that is where the punch is.
 * The voice reads <short pause> as silence. Captions never see it.
 */
export function pauseBeforePunch(text = '') {
  const parts = String(text).trim().split(/(?<=[.!?])\s+/u);
  if (parts.length < 2 || parts.some((p) => p.includes('<'))) return String(text).trim();
  return `${parts.slice(0, -1).join(' ')} <short pause> ${parts.at(-1)}`;
}

export function pcmToWav(pcmBuffer, sampleRate = 24000) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmBuffer.length, 40);
  return Buffer.concat([header, pcmBuffer]);
}

export function getWavDurationSeconds(wavBuffer, fallbackSampleRate = 24000) {
  if (!wavBuffer || wavBuffer.length < 44) return 0;
  if (wavBuffer.toString('ascii', 0, 4) === 'RIFF' && wavBuffer.toString('ascii', 8, 12) === 'WAVE') {
    const byteRate = wavBuffer.readUInt32LE(28);
    if (byteRate > 0) {
      let offset = 12;
      while (offset + 8 <= wavBuffer.length) {
        const chunkId = wavBuffer.toString('ascii', offset, offset + 4);
        const chunkSize = wavBuffer.readUInt32LE(offset + 4);
        if (chunkId === 'data') return chunkSize / byteRate;
        offset += 8 + chunkSize + (chunkSize % 2);
      }
      return (wavBuffer.length - 44) / byteRate;
    }
  }
  return wavBuffer.length / (fallbackSampleRate * 2);
}

/** How long to wait after a 429, or null when the daily quota is gone and waiting is pointless. */
export function rateLimitWaitMs(errorBody = {}, attempt = 1) {
  const details = Array.isArray(errorBody?.error?.details) ? errorBody.error.details : [];
  const quotaIds = details.flatMap((d) => (d?.violations || []).map((v) => String(v?.quotaId || '')));
  if (quotaIds.some((id) => /PerDay/i.test(id))) return null;
  const hinted = parseFloat(details.find((d) => d?.retryDelay)?.retryDelay);
  const seconds = Number.isFinite(hinted) ? hinted + 1 : 15 * attempt;
  return Math.min(65, Math.max(1, seconds)) * 1000;
}

/** Synthesize one Telugu sentence with one model. Returns a WAV buffer, or null after logging why. */
export async function synthesizeGeminiLine(
  text,
  {
    apiKey,
    model = GEMINI_TTS_PRIMARY,
    voiceName,
    style = '',
    maxAttempts = 5,
    beforeRequest = async () => {},
    fetchFn = globalThis.fetch,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    log = console.log
  }
) {
  const maxExpectedSeconds = Math.max(10, Math.ceil(text.length / 9.5) + 5);
  let useStyle = Boolean(style);

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const last = attempt === maxAttempts;
    try {
      await beforeRequest(model);
      const part = useStyle ? { text, speech_metadata: { style } } : { text };
      const res = await fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        signal: AbortSignal.timeout(text.length > 600 ? 300000 : 90000),
        body: JSON.stringify({
          contents: [{ parts: [part] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } }
          }
        })
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        log(`Gemini TTS (${model}, attempt ${attempt}/${maxAttempts}) HTTP ${res.status}: ${String(body?.error?.message || '').slice(0, 300)}`);
        if (res.status === 400 && useStyle) {
          useStyle = false; // Style is optional: retry with the plain line.
          continue;
        }
        if (res.status !== 429 && res.status < 500) return null;
        const waitMs = res.status === 429 ? rateLimitWaitMs(body, attempt) : 3000 * attempt;
        if (waitMs === null) {
          log(`Gemini TTS (${model}): daily quota used up.`);
          return null;
        }
        if (!last) await sleep(waitMs);
        continue;
      }

      const data = await res.json();
      const audioPart = data?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
      if (!audioPart) {
        log(`Gemini TTS (${model}, attempt ${attempt}/${maxAttempts}) returned no audio.`);
        continue;
      }
      const raw = Buffer.from(audioPart.inlineData.data, 'base64');
      const wav = raw.toString('ascii', 0, 4) === 'RIFF' ? raw : pcmToWav(raw, 24000);
      const dur = getWavDurationSeconds(wav, 24000);
      if (dur > maxExpectedSeconds) {
        log(`Gemini TTS (${model}) too long (${dur.toFixed(1)}s > ${maxExpectedSeconds}s); retrying.`);
        continue;
      }
      return wav;
    } catch (err) {
      log(`Gemini TTS (${model}, attempt ${attempt}/${maxAttempts}) error: ${err.message}`);
      if (!last) await sleep(3000 * attempt);
    }
  }
  return null;
}
