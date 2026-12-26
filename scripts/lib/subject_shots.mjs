import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PHOTO_DIR = path.join(REPO_ROOT, 'assets', 'photos');
const MAX_SHOTS = 4;

const hasText = (v) => typeof v === 'string' && v.trim().length > 0;
const isNumberList = (v, n) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);

/** Photos may only come from assets/photos, so a script can never read other files. */
function photoPath(asset) {
  const full = path.resolve(REPO_ROOT, String(asset || ''));
  return full.startsWith(PHOTO_DIR + path.sep) ? full : null;
}

/** Problems with a subject_view shot list, in plain words. An empty list means it can be drawn. */
export function checkShots(shots) {
  if (!Array.isArray(shots) || shots.length === 0) return ['needs at least one picture in "shots"'];
  const errors = [];
  if (shots.length > MAX_SHOTS) errors.push(`at most ${MAX_SHOTS} pictures per line, found ${shots.length}`);
  for (const [i, s] of shots.entries()) {
    const at = `shots[${i}]`;
    switch (s?.kind) {
      case 'photo': {
        const file = photoPath(s.asset);
        if (!file) errors.push(`${at}: photo must be inside assets/photos`);
        else if (!fs.existsSync(file)) errors.push(`${at}: photo not found (${s.asset})`);
        if (!hasText(s.credit)) errors.push(`${at}: photo needs a "credit"`);
        break;
      }
      case 'map':
        if (!isNumberList(s.to, 3)) errors.push(`${at}: map needs "to": [longitude, latitude, width in degrees]`);
        break;
      case 'sign':
        if (!hasText(s.text)) errors.push(`${at}: sign needs "text"`);
        break;
      case 'flags':
        if (!s.from && !s.to) errors.push(`${at}: flags needs "from" or "to"`);
        break;
      case 'crowd':
        break;
      default:
        errors.push(`${at}: unknown picture kind "${s?.kind}"`);
    }
  }
  return errors;
}

/** Copy of the scene data with each photo's bytes attached; file:// images would block frame capture. */
function withPhotoBytes(data) {
  if (!Array.isArray(data?.shots)) return data;
  return {
    ...data,
    shots: data.shots.map((s) => {
      if (s?.kind !== 'photo') return s;
      const file = photoPath(s.asset);
      if (!file) throw new Error(`Photo must be inside assets/photos: ${s.asset}`);
      const type = /\.png$/i.test(file) ? 'png' : 'jpeg';
      return { ...s, src: `data:image/${type};base64,${fs.readFileSync(file).toString('base64')}` };
    })
  };
}

/** configureScene for any scene, loading its photos (and the previous scene's) first. */
export async function configureSceneWithPhotos(page, cfg) {
  const full = { ...cfg, data: withPhotoBytes(cfg.data), prevData: withPhotoBytes(cfg.prevData) };
  return page.evaluate(async (c) => {
    await window.PP_PRELOAD_SHOTS(c.data, c.prevData);
    return window.configureScene(c);
  }, full);
}
