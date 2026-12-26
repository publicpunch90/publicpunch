import fs from 'node:fs';
import path from 'node:path';

export function readScripts(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
    .map((file) => ({ file, script: JSON.parse(fs.readFileSync(path.join(dir, file), 'utf-8')) }));
}

/** What will post, what is finished but not queued, and what has already gone out. */
export function stockReport({ queue, ready, state }) {
  const posted = new Set(Object.keys(state?.posted || {}));
  const skipped = new Set(Object.keys(state?.skipped || {}));
  const live = queue.filter(({ script }) => !posted.has(script.id) && !skipped.has(script.id));
  return {
    shorts: live.filter(({ script }) => script.type === 'short').length,
    longs: live.filter(({ script }) => script.type === 'long').length,
    waiting: ready.filter(({ script }) => !posted.has(script.id)),
    alreadyPosted: queue.filter(({ script }) => posted.has(script.id)).map(({ script }) => script.id)
  };
}

/** Move the next N reviewed scripts from ready to queue, earliest publish_date first. Never overwrites. */
export function releaseScripts(ready, count, { readyDir, queueDir }) {
  const next = [...ready]
    .sort((a, b) => String(a.script.publish_date || '9999').localeCompare(String(b.script.publish_date || '9999')))
    .slice(0, count);
  for (const { file } of next) {
    if (fs.existsSync(path.join(queueDir, file))) throw new Error(`${file} is already in the queue.`);
  }
  fs.mkdirSync(queueDir, { recursive: true });
  for (const { file } of next) fs.renameSync(path.join(readyDir, file), path.join(queueDir, file));
  return next.map(({ file }) => file);
}
