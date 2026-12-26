const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
/** Letters as a reader sees them. Telugu uses about two code points for each. */
export const letters = (text) => [...seg.segment(String(text))].length;

const LINE = 42;

/** Break one sentence into screens of up to two lines of 42 letters. */
function screens(text) {
  const lines = [];
  let line = '';
  for (const word of String(text).trim().split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && letters(next) > LINE) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return Array.from({ length: Math.ceil(lines.length / 2) }, (_, i) => lines.slice(i * 2, i * 2 + 2).join('\n'));
}

const stamp = (sec) => {
  const ms = Math.max(0, Math.round(sec * 1000));
  const two = (n) => String(n).padStart(2, '0');
  return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)},${String(ms % 1000).padStart(3, '0')}`;
};

/** scenes: [{ durationSec, sentences: [{ text, startSec, endSec }] }] in playing order. */
export function buildSrt(scenes) {
  const cues = [];
  let offset = 0;
  for (const scene of scenes) {
    for (const s of scene.sentences || []) {
      const parts = screens(s.text);
      const total = parts.reduce((n, p) => n + letters(p), 0) || 1;
      let at = s.startSec;
      for (const text of parts) {
        const end = at + ((s.endSec - s.startSec) * letters(text)) / total;
        cues.push({ from: offset + at, to: offset + Math.min(end, scene.durationSec), text });
        at = end;
      }
    }
    offset += scene.durationSec;
  }
  return cues.map((c, i) => `${i + 1}\n${stamp(c.from)} --> ${stamp(c.to)}\n${c.text}\n`).join('\n');
}

/** Add subtitles to a posted video. A failure here is reported and never undoes the post. */
export async function uploadCaptions({ token, videoId, srt, language, fetchFn = fetch }) {
  const boundary = 'engine-captions';
  const body = [
    `--${boundary}`, 'Content-Type: application/json; charset=UTF-8', '', JSON.stringify({ snippet: { videoId, language, name: '', isDraft: false } }),
    `--${boundary}`, 'Content-Type: application/octet-stream', '', srt, `--${boundary}--`, ''
  ].join('\r\n');
  try {
    const res = await fetchFn('https://www.googleapis.com/upload/youtube/v3/captions?uploadType=multipart&part=snippet', {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': `multipart/related; boundary=${boundary}` }, body
    });
    if (res.ok) return { ok: true };
    return { ok: false, reason: res.status === 403 ? 'YouTube sign-in does not allow subtitles yet. Run "npm run yt:auth" again.' : `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, reason: err.message };
  }
}
