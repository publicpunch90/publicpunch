import fs from 'node:fs';
import path from 'node:path';

export const BGM_DIR = path.resolve('assets/bgm');

export const BGM_TRACKS = Object.freeze({
  unanswered_questions: {
    id: 'unanswered_questions',
    title: 'Unanswered Questions',
    file: 'unanswered_questions.mp3',
    artist: 'Kevin MacLeod',
    source: 'incompetech.com',
    license: 'CC BY 4.0',
    credit: 'Music: "Unanswered Questions" Kevin MacLeod (incompetech.com) • Licensed under CC BY 4.0'
  },
  the_complex: {
    id: 'the_complex',
    title: 'The Complex',
    file: 'the_complex.mp3',
    artist: 'Kevin MacLeod',
    source: 'incompetech.com',
    license: 'CC BY 4.0',
    credit: 'Music: "The Complex" Kevin MacLeod (incompetech.com) • Licensed under CC BY 4.0'
  },
  division: {
    id: 'division',
    title: 'Division',
    file: 'division.mp3',
    artist: 'Kevin MacLeod',
    source: 'incompetech.com',
    license: 'CC BY 4.0',
    credit: 'Music: "Division" Kevin MacLeod (incompetech.com) • Licensed under CC BY 4.0'
  }
});

/**
 * Select the most fitting royalty-free CC BY 4.0 BGM track based on content.
 * - `division`: debt, budget deficit, unspent MPLADS, Polavaram CAG, RTI penalty
 * - `the_complex`: long-form deep dives, district reports, town receipts, record claims
 * - `unanswered_questions`: MP/MLA profiles, votes, general facts, true/false
 */
export function selectBgmTrack(payload = {}) {
  const slot = String(payload.slot || payload.mode || '').toLowerCase();
  const mood = String(payload.mood || '').toLowerCase();
  const id = String(payload.fact_id || payload.episode_id || payload.content_id || '').toLowerCase();
  const text = `${payload.headline_te || ''} ${payload.title_te || ''} ${payload.summary_te || ''}`;

  // Requirement C16: serious mood (deaths/accidents) always gets soft, gentle music (no upbeat/tense beat)
  if (
    mood === 'serious' ||
    /(మరణ|మరణాలు|ప్రమాద|ప్రమాదాలు|దుర్ఘటన|death|deaths|accident|accidents|tragedy|fatal)/iu.test(text)
  ) {
    return { ...BGM_TRACKS.unanswered_questions, volume: 0.09, mood: 'serious' };
  }

  // Avva Shorts rotate the tracks by posting order, so two Shorts in a row never share one.
  if (Number.isInteger(payload.rotation_index) && payload.rotation_index >= 0) {
    const order = [BGM_TRACKS.unanswered_questions, BGM_TRACKS.the_complex, BGM_TRACKS.division];
    return order[payload.rotation_index % order.length];
  }

  if (
    /^acc_(14|15|16|17|18|19|20)/.test(id) ||
    /(అప్పు|బడ్జెట్|లోటు|జరిమానా|ఖర్చు కాలేదు|CAG|పోలవరం|RTI|సమాచార హక్కు)/iu.test(text)
  ) {
    return BGM_TRACKS.division;
  }

  if (
    slot === 'long_district' ||
    slot === 'long_deep_dive' ||
    slot === 'district_record' ||
    slot === 'town_receipt' ||
    slot === 'public_money'
  ) {
    return BGM_TRACKS.the_complex;
  }

  return BGM_TRACKS.unanswered_questions;
}

/** Resolve local MP3 path for a selected track (returns null if file missing). */
export function resolveBgmPath(track) {
  if (!track?.file) return null;
  const full = path.join(BGM_DIR, track.file);
  return fs.existsSync(full) ? full : null;
}
