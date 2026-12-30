import { punchWordCount } from '../../scripts/lib/shots.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { formalWords, loadLanguage } from './language.mjs';

const words = (text = '') => String(text).trim().split(/\s+/).filter(Boolean);
const ARCHETYPES_PATH = path.resolve('engine/rules/archetypes.json');
const isAvvaSeries = (script) => /^avva_/.test(String(script.series || script.format || ''));

/** Story shapes and endings, and how many earlier Shorts each must differ from. */
export function loadArchetypes(file = ARCHETYPES_PATH) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf-8')) : { archetypes: {}, endings: {}, window: 2, structure_window: 4 };
}

/** The first spoken phrase, up to the first pause (comma or full stop): what a viewer hears before deciding to stay. */
export function firstSentence(text = '') {
  const m = String(text).trim().match(/^[^,.?!।]*[,.?!।]?/u);
  return (m ? m[0] : '').trim();
}

/** Shorts posted or queued just before this one, nearest first (by publish_date). */
export function previousScripts(script, others = [], count = 4) {
  if (!script.publish_date) return [];
  return others
    .filter((o) => o.id !== script.id && o.publish_date && String(o.publish_date) < String(script.publish_date) && (o.type || 'short') === (script.type || 'short'))
    .sort((a, b) => String(b.publish_date).localeCompare(String(a.publish_date)))
    .slice(0, count);
}

const MAX_SENTENCE_WORDS = 12;
/** Average words per sentence: above this a script sounds read out, not spoken. */
const SPOKEN_AVERAGE = 7;

/** Every spoken sentence of a script, in order. */
export function sentencesOf(script) {
  return beatsOf(script).flatMap((b) => b.line.split(/(?<=[.!?।])\s+/u)).map((s) => s.trim()).filter(Boolean);
}

const PROOF_SCENES = new Set(['source_proof', 'document_check']);

/** Normalise dialogue scripts and scene scripts to one list of spoken beats. */
export function beatsOf(script = {}) {
  const list = Array.isArray(script.dialogue) && script.dialogue.length ? script.dialogue : script.scenes || [];
  return list.map((b) => ({
    line: String(b.line || b.narration || '').trim(),
    text: String(b.on_screen_text || '').trim(),
    scene: String(b.scene || b.visual || ''),
    punch: Array.isArray(b.punch) ? b.punch.map(String) : [],
    proof: PROOF_SCENES.has(b.scene) || Boolean(b.proof_screen)
  }));
}

export function estimateSeconds(script, wordsPerMinute) {
  const n = beatsOf(script).reduce((sum, b) => sum + words(b.line).length, 0);
  return Math.round((n / wordsPerMinute) * 60);
}

/** Share of the scene order two scripts have in common (longest common subsequence), 0 to 1. */
export function sceneOrderOverlap(a, b) {
  const x = beatsOf(a).map((s) => s.scene);
  const y = beatsOf(b).map((s) => s.scene);
  if (!x.length || !y.length) return 0;
  let prev = new Array(y.length + 1).fill(0);
  for (const xi of x) {
    const row = [0];
    for (let j = 1; j <= y.length; j++) row[j] = xi === y[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], row[j - 1]);
    prev = row;
  }
  return prev[y.length] / Math.max(x.length, y.length);
}

/** Word starts, so that inflected forms of one word still match (పెన్షన్, పెన్షన్లు). */
export function wordStems(text, size = 4) {
  return new Set(words(String(text).toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' '))
    .map((w) => [...w])
    .filter((w) => w.length >= size || w.every((c) => /\p{N}/u.test(c)))
    .map((w) => w.slice(0, size).join('')));
}

/** Figures too exact to follow by ear: four or more significant digits. Plain years are left alone. */
export function hardNumbers(text) {
  return (String(text).match(/\d(?:[\d,]*\d)?(?:\.\d+)?/g) || []).filter((raw) => {
    if (/^(?:1\d|20)\d\d$/.test(raw)) return false;
    const digits = raw.replace(/[,.]/g, '').replace(/^0+/, '');
    return (raw.includes('.') ? digits : digits.replace(/0+$/, '')).length >= 4;
  });
}

/**
 * Editorial check of one script. These are rules of thumb, not a prediction of views.
 * level "fix" = do not release yet; "improve" = worth doing.
 */
export function checkScript(script, profile, { others = [], voiceDir = path.resolve('assets/voice'), lang = loadLanguage(profile.language) } = {}) {
  const items = [];
  const add = (id, level, ok, message) => items.push({ id, level, ok, message });
  const beats = beatsOf(script);
  const isLong = script.type === 'long';
  const title = String(script.title || '').trim();
  const first = beats[0]?.line || '';
  const last = beats[beats.length - 1]?.line || '';
  const pace = (!isLong && profile.short_words_per_minute) || profile.words_per_minute;
  const seconds = estimateSeconds(script, pace);
  const secondsOf = (text) => (words(text).length / pace) * 60;

  add('title_length', 'fix', title.length > 0 && title.length <= (isLong ? 70 : 50),
    `Title is ${title.length} characters. Keep it within ${isLong ? 70 : 50} so phones do not cut it.`);
  add('title_question', 'improve', !/\?\s*$/u.test(title), 'Title ends in a question. Try stating the surprise instead, and keep one thing back.');

  // The opening is what a viewer meets in the first 10 seconds of a Short, or 45 seconds of a long video.
  const opening = [];
  for (let t = 0, i = 0; i < beats.length && (t < (isLong ? 45 : 10) || i < 2); i++) {
    opening.push(beats[i].line, beats[i].text);
    t += secondsOf(beats[i].line);
  }
  const promised = wordStems(`${title} ${script.thumbnail_text || ''}`);
  const delivered = wordStems(opening.join(' '));
  add('promise_match', 'improve', !promised.size || [...promised].some((w) => delivered.has(w)),
    'The opening shares no word with the title or thumbnail. Show in the first seconds what the title promised.');

  if (lang) add('cold_open', 'fix', !lang.greeting.test(first), 'Opens with a greeting or "in this video". Start on the surprise.');
  const hookSeconds = secondsOf(first);
  if (!isLong) {
    // Avva Shorts post with no review, so a slow first sentence blocks them.
    const firstSecs = secondsOf(firstSentence(first));
    // A news punch lands its claim faster: the series sets its own limit.
    const firstLimit = Number(profile.series?.[script.series]?.first_sentence_seconds) || 3;
    add('first_sentence', isAvvaSeries(script) ? 'fix' : 'improve', words(first).length > 0 && firstSecs <= firstLimit,
      `The first phrase takes about ${firstSecs.toFixed(1)} seconds before any pause. Put a comma or a full stop within the first ${firstLimit} seconds.`);
    const coverText = `${script.thumbnail_text || ''} ${script.cover?.big || ''}`;
    add('hook_number', 'improve', /\d/.test(`${firstSentence(first)} ${coverText}`),
      'Neither the first sentence nor the cover shows a number. Put the figure on screen from the first frame.');
  }
  add('hook_length', 'improve', words(first).length > 0 && hookSeconds <= (isLong ? 15 : 8),
    `First line takes about ${Math.ceil(hookSeconds)} seconds. Reach the surprise within ${isLong ? 15 : 8}.`);

  if (!isLong) {
    const n = words(beats[0]?.text).length;
    add('hook_silent', 'improve', n >= 1 && n <= 7,
      n ? `First screen has ${n} words. Cut to 7 or fewer so it reads at a glance.` : 'First screen has no text. Many people meet a Short with the sound off.');
  }

  if (isLong) {
    add('length', 'improve', seconds >= profile.long_minutes_min * 60,
      `About ${(seconds / 60).toFixed(1)} minutes of speech. Mid-video ads need ${profile.long_minutes_min} minutes; add story, never filler.`);
  } else {
    const { min, max } = profile.short_seconds;
    add('length', 'fix', seconds >= min && seconds <= max, `About ${seconds} seconds of speech. Target ${min} to ${max}.`);
  }

  if (lang) {
    const turns = beats.filter((b) => lang.turn.test(b.line)).length;
    const wanted = isLong ? Math.max(2, Math.floor(seconds / 120)) : 2;
    add('turns', 'improve', turns >= wanted, `${turns} line(s) turn the story with a "but" or "so". Aim for ${wanted} or more.`);

    const big = beats.filter((b) => lang.big_unit.test(b.line) || hardNumbers(b.line).length);
    const compared = (script.claims || []).some((c) => c.type === 'derived') || big.some((b) => lang.comparison.test(b.line));
    add('compare_number', 'improve', !big.length || compared, 'A large number has no everyday comparison. Say what it means per person, per day or in pensions.');

    if (!isLong) {
      add('clean_ending', 'improve', !lang.farewell.test(last) && secondsOf(last) <= 9,
        `Last line takes about ${Math.ceil(secondsOf(last))} seconds. Stop within 9, with no thanks or subscribe request.`);
    }
  }
  const sentences = sentencesOf(script);
  const tooLong = sentences.filter((x) => words(x).length > MAX_SENTENCE_WORDS);
  add('short_sentences', 'fix', !tooLong.length,
    `${tooLong.length} sentence(s) run past ${MAX_SENTENCE_WORDS} words. Say one thought per sentence: "${(tooLong[0] || '').slice(0, 60)}..."`);
  const average = sentences.reduce((n, x) => n + words(x).length, 0) / (sentences.length || 1);
  add('spoken_rhythm', 'improve', average <= SPOKEN_AVERAGE,
    `Sentences average ${average.toFixed(1)} words. Friends talk in ${SPOKEN_AVERAGE} or fewer.`);
  const crowded = sentences.filter((x) => (x.match(/\d[\d,.]*/g) || []).length > 2);
  add('one_number', 'improve', !crowded.length, `Too many numbers in one sentence: "${(crowded[0] || '').slice(0, 60)}". Give one, then say what it means.`);
  if (lang) {
    const stiff = formalWords(beats.map((b) => `${b.line} ${b.text}`).join(' '), lang.formal);
    add('spoken_words', 'improve', !stiff.length, `Written words, not spoken ones: ${stiff.map(([w, say]) => `${w} (say: ${say})`).join('; ')}.`);
    const empty = lang.weak ? sentences.filter((x) => lang.weak.test(x)) : [];
    add('strong_lines', 'improve', !empty.length, `This sentence says nothing yet: "${(empty[0] || '').slice(0, 60)}". Delete it, or put a fact, a turn or a joke there.`);
  }
  const exact = [...new Set(beats.flatMap((b) => hardNumbers(b.line)))];
  add('round_numbers', 'improve', !exact.length, `Hard to follow by ear: ${exact.join(', ')}. Speak a rounded figure and keep the exact one on screen.`);

  if (isLong && lang && seconds >= 360) {
    let t = 0;
    const hooks = [];
    for (const b of beats) {
      if (/\?/.test(b.line) || lang.turn.test(b.line)) hooks.push([t, t + secondsOf(b.line)]);
      t += secondsOf(b.line);
    }
    const missing = [3, 6].filter((m) => m * 60 < seconds - 60 && !hooks.some(([from, to]) => from <= (m + 0.75) * 60 && to >= (m - 0.75) * 60));
    add('re_hook', 'improve', !missing.length, `No new question or turn near minute ${missing.join(' and ')}.`);
  }

  add('proof', 'improve', beats.some((b) => b.proof),
    'No source is shown on screen. A source_proof scene shows the publisher and the exact quote.');
  const real = (script.claims || []).filter((c) => /^https?:\/\//i.test(c.source_url || ''));
  const hosts = new Set(real.map((c) => new URL(c.source_url).hostname.replace(/^www\./, '')));
  add('two_sources', 'improve', hosts.size >= 2, `Claims rest on ${hosts.size} website(s). Two independent ones are safer.`);

  const voice = ['mp3', 'wav', 'm4a'].some((ext) => fs.existsSync(path.join(voiceDir, `${script.id}.${ext}`)));
  add('own_voice', 'improve', voice, `No human recording at assets/voice/${script.id}.mp3. The renderer reads mp3 only.`);

  add('ending_question', 'improve', /\?|కామెంట్|comment/iu.test(last), 'End on one question viewers can answer from their own life.');

  const badPunch = beats.flatMap((b) => b.punch.filter((p) => !p.trim() || punchWordCount(p) > 3 || !b.line.includes(p.trim())));
  add('punch_words', 'fix', !badPunch.length, `Punch words must be 1 to 3 words, copied exactly from the spoken line: ${badPunch.map((p) => `"${p}"`).join(', ')}.`);

  if (!isLong && script.series === 'avva_punch') {
    const points = beats.filter((b) => b.scene === 'punch_point').length;
    add('punch_points', 'fix', points >= 3 && points <= 5, `${points} numbered point(s). A punch Short makes 3 to 5, one sentence each.`);
    add('punch_proof', 'fix', beats.some((b) => b.scene === 'source_proof'), 'No source_proof scene. A news punch shows the paper or the GO it quotes.');
    add('punch_verdict', 'improve', beats.some((b) => b.scene === 'avva_punchline'), "No avva_punchline. Give Avva's verdict before the question.");
    if (script.evergreen !== true) {
      const news = profile.news || {};
      const fresh = Number(news.fresh_days) || 2;
      const gap = script.news_date && script.publish_date ? (Date.parse(script.publish_date) - Date.parse(script.news_date)) / 86400000 : NaN;
      add('news_date', 'fix', gap >= 0 && gap <= fresh,
        script.news_date ? `Posts ${gap} day(s) after the news on ${script.news_date}. News Shorts post within ${fresh} days.` : 'Set "news_date": the day the news broke. A news punch posts within two days of it, or set "evergreen": true.');
    }
  }

  // Compare with the Shorts just before it when dates are known, otherwise with everything.
  const shapes = loadArchetypes();
  // A daily news format repeats its shape on purpose; the topic, source and verdict change every day.
  const repeatable = new Set(shapes.repeatable || []);
  const repeats = repeatable.has(script.archetype);
  const neighbours = previousScripts(script, others, shapes.structure_window || 4);
  const pool = neighbours.length ? neighbours : others;
  let closest = { id: '', overlap: 0 };
  for (const other of pool) {
    if (other.id === script.id) continue;
    const overlap = sceneOrderOverlap(script, other);
    if (overlap > closest.overlap) closest = { id: other.id, overlap };
  }
  add('fresh_structure', neighbours.length && isAvvaSeries(script) && !repeats ? 'fix' : 'improve', closest.overlap < 0.8,
    `Scene order is ${Math.round(closest.overlap * 100)}% the same as "${closest.id}". Change the order so videos do not look like one template.`);

  if (!isLong && isAvvaSeries(script)) {
    const known = (v, list) => Boolean(v) && Object.hasOwn(list || {}, v);
    add('archetype', 'fix', known(script.archetype, shapes.archetypes) && known(script.ending, shapes.endings),
      `Set "archetype" (${Object.keys(shapes.archetypes || {}).join(', ')}) and "ending" (${Object.keys(shapes.endings || {}).join(', ')}).`);
    const recent = previousScripts(script, others, shapes.window || 2);
    const sameShape = repeats ? null : recent.find((o) => o.archetype && o.archetype === script.archetype);
    const sameEnd = recent.find((o) => o.ending && o.ending === script.ending);
    add('variety', 'fix', !sameShape && !sameEnd,
      sameShape ? `"${sameShape.id}" just before this one is also a ${script.archetype}. Pick another story shape.`
        : `"${sameEnd?.id}" just before this one also ends with ${script.ending}. Pick another ending.`);
  }

  const failed = items.filter((i) => !i.ok);
  return { id: script.id, title, seconds, items, blocking: failed.filter((i) => i.level === 'fix'), improvements: failed.filter((i) => i.level === 'improve') };
}
