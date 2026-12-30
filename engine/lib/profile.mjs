import fs from 'node:fs';
import path from 'node:path';

export const PROFILE_PATH = path.resolve('config/channel.json');

/** Check a channel profile and return a list of problems (empty when valid). */
export function profileErrors(profile) {
  const errors = [];
  if (!profile || typeof profile !== 'object') return ['Profile is not an object.'];
  for (const key of ['name', 'handle', 'language', 'region', 'promise']) {
    if (!String(profile[key] || '').trim()) errors.push(`"${key}" is missing.`);
  }
  if (!(Number(profile.words_per_minute) > 0)) errors.push('"words_per_minute" must be a positive number.');
  if (profile.short_words_per_minute !== undefined && !(Number(profile.short_words_per_minute) > 0)) errors.push('"short_words_per_minute" must be a positive number.');
  const s = profile.short_seconds || {};
  if (!(Number(s.min) > 0 && Number(s.max) > Number(s.min))) errors.push('"short_seconds" needs min and max, with max above min.');
  if (!(Number(profile.long_minutes_min) > 0)) errors.push('"long_minutes_min" must be a positive number.');
  if (!Array.isArray(profile.radar?.queries) || profile.radar.queries.length === 0) errors.push('"radar.queries" needs at least one search.');
  const t = profile.schedule || {};
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!Array.isArray(t.short_times) || !t.short_times.length || !t.short_times.every((x) => time.test(x))) errors.push('"schedule.short_times" needs times such as "20:00".');
  if (!Array.isArray(t.long_slots) || !t.long_slots.every((x) => /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat)$/.test(x.day) && time.test(x.time))) errors.push('"schedule.long_slots" needs entries such as { "day": "Sat", "time": "19:00" }.');
  try {
    new Intl.DateTimeFormat('en', { timeZone: String(t.time_zone || '-') });
  } catch {
    errors.push('"schedule.time_zone" must be a name such as "Asia/Kolkata".');
  }
  if (profile.script_regex) {
    try {
      new RegExp(profile.script_regex, 'u');
    } catch {
      errors.push('"script_regex" is not a valid regular expression.');
    }
  }
  return errors;
}

export function loadProfile(profilePath = PROFILE_PATH) {
  if (!fs.existsSync(profilePath)) {
    throw new Error(`No channel profile at ${profilePath}. Copy config/channel.example.json to config/channel.json and edit it.`);
  }
  const profile = JSON.parse(fs.readFileSync(profilePath, 'utf-8'));
  const errors = profileErrors(profile);
  if (errors.length) throw new Error(`Channel profile has problems:\n- ${errors.join('\n- ')}`);
  return profile;
}

/** How fast the finished voice runs, and the gap after each scene. A missing or unreadable profile changes nothing. */
export function voicePace(type = 'short', profile = null) {
  const plain = { speed: 1, scene_gap: 0.45 };
  try {
    const set = (profile || JSON.parse(fs.readFileSync(PROFILE_PATH, 'utf-8'))).voice_pace?.[type] || {};
    const speed = Number(set.speed);
    const gap = Number(set.scene_gap);
    return {
      speed: speed >= 0.8 && speed <= 1.5 ? speed : plain.speed,
      scene_gap: gap >= 0.1 && gap <= 1 ? gap : plain.scene_gap
    };
  } catch {
    return plain;
  }
}
