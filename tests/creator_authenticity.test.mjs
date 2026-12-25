import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  contentIdToVoiceCandidates,
  findCreatorVoicePath,
  findCreatorNote,
  attachCreatorNoteVerbatim,
  redactPersonalDetails,
  sanitizeProofScreen,
  validateProofScreens,
  checkScriptSimilarity,
  isRepeatedRepProfile,
  getEpisodeFullScript
} from '../scripts/lib/creator_authenticity.mjs';
import { validateCreatorNote } from '../scripts/lib/validator.mjs';
import { LONG_FORMATS, pickNextFormat, buildFormatEpisode } from '../scripts/lib/long_formats.mjs';
import { buildShortsPlan } from '../scripts/cut_shorts_from_long.mjs';

test('voice lookup supports exact and sanitized content_id filenames', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-voice-'));
  try {
    const cands = contentIdToVoiceCandidates('long_format:explainer_budget_flow');
    assert.ok(cands.includes('long_format:explainer_budget_flow'));
    assert.ok(cands.includes('long_format__explainer_budget_flow'));
    assert.ok(cands.includes('long_format_explainer_budget_flow'));

    const mp3Path = path.join(tmpDir, 'long_format__explainer_budget_flow.mp3');
    fs.writeFileSync(mp3Path, Buffer.from('fake-mp3-bytes'));
    assert.equal(findCreatorVoicePath('long_format:explainer_budget_flow', tmpDir), mp3Path);
    assert.equal(findCreatorVoicePath('missing:id', tmpDir), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('creator note is inserted word-for-word and missing notes are marked missing', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-notes-'));
  const notesFile = path.join(tmpDir, 'creator_notes.json');
  try {
    fs.writeFileSync(
      notesFile,
      JSON.stringify([
        {
          content_id: 'long_format:explainer_budget_flow',
          my_opinion: 'మా ఊరి రోడ్డు బిల్లులను నేను ఆర్టీఐ ద్వారా అడిగి చూశాను.',
          my_example: 'మీరు కూడా గ్రామ సభలో పనుల జాబితా అడగండి.'
        }
      ])
    );

    const note = findCreatorNote('long_format:explainer_budget_flow', notesFile);
    assert.ok(note);
    const ep = buildFormatEpisode('explainer');
    const merged = attachCreatorNoteVerbatim(ep, note);
    assert.equal(merged.creator_note_status, 'attached');
    const noteChapter = merged.chapters.find((c) => c.is_creator_note);
    assert.ok(noteChapter);
    assert.ok(noteChapter.narration.includes(note.my_opinion));
    assert.ok(noteChapter.narration.includes(note.my_example));

    assert.equal(findCreatorNote('long_format:nonexistent', notesFile), null);
    const omitted = attachCreatorNoteVerbatim(ep, null);
    assert.equal(omitted.creator_note_status, 'omitted');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('validator allows practical civic advice but blocks party opinions, accusations, and voting advice', () => {
  assert.equal(
    validateCreatorNote({
      my_opinion: 'ప్రజలు గ్రామ సభకు వెళ్లి పనుల బిల్లులు తనిఖీ చేయాలి.',
      my_example: 'అవసరమైతే ఆర్టీఐ దరఖాస్తు వేసి 30 రోజుల్లో జవాబు కోరండి.'
    }).ok,
    true
  );

  assert.equal(
    validateCreatorNote({ my_opinion: 'TDP is better than YSRCP in this district.' }).ok,
    false
  );
  assert.equal(
    validateCreatorNote({ my_opinion: 'ఈ నాయకుడు అవినీతి చేశారు.' }).ok,
    false
  );
  assert.equal(
    validateCreatorNote({ my_opinion: 'వచ్చే ఎన్నికల్లో ఆయనకు ఓటు వేయండి.' }).ok,
    false
  );
  assert.equal(
    validateCreatorNote({ my_opinion: 'Do not vote for this party.' }).ok,
    false
  );
});

test('5 long formats have distinct openings, scene orders, endings, and never repeat twice in a row', () => {
  assert.deepEqual([...LONG_FORMATS], ['explainer', 'step_by_step', 'myth_vs_fact', 'comparison', 'qa']);

  for (const fmt of LONG_FORMATS) {
    assert.notEqual(pickNextFormat(fmt, fmt), fmt, `Format ${fmt} should not repeat back-to-back`);
    assert.notEqual(pickNextFormat(fmt, ''), fmt);
  }

  const eps = LONG_FORMATS.map((f) => buildFormatEpisode(f));
  assert.equal(new Set(eps.map((e) => e.opening_style)).size, 5);
  assert.equal(new Set(eps.map((e) => e.ending_style)).size, 5);
  assert.equal(new Set(eps.map((e) => e.scene_order.join('|'))).size, 5);
  assert.equal(new Set(eps.map((e) => e.layout_variant)).size, 5);
});

test('every format has at least 3 proof screens and redacts personal details (PII)', () => {
  for (const fmt of LONG_FORMATS) {
    const ep = buildFormatEpisode(fmt);
    const check = validateProofScreens(ep, 3);
    assert.equal(check.ok, true, `Format ${fmt} needs >=3 proof screens, got ${check.count}`);
  }

  const raw = 'Aadhaar 1234 5678 9012 Phone +91 9876543210 PAN ABCDE1234F Email test@example.com IFSC SBIN0001234 a/c 123456789012';
  const redacted = redactPersonalDetails(raw);
  assert.equal(redacted.includes('1234 5678 9012'), false);
  assert.equal(redacted.includes('9876543210'), false);
  assert.equal(redacted.includes('ABCDE1234F'), false);
  assert.equal(redacted.includes('test@example.com'), false);
  assert.equal(redacted.includes('SBIN0001234'), false);
  assert.equal(redacted.includes('123456789012'), false);

  const sanitized = sanitizeProofScreen({
    proof_type: 'form',
    proof_title: 'Form Sample',
    rows: [{ label: 'Mobile', value: '9876543210' }]
  });
  assert.equal(sanitized.redacted, true);
  assert.equal(sanitized.rows[0].value.includes('9876543210'), false);
});

test('similarity gate blocks scripts with >30% near-identical sentences and repeated MP/MLA profiles', () => {
  const ep = buildFormatEpisode('explainer');
  const script = getEpisodeFullScript(ep);
  const history = [{ content_id: 'other:old_video', script_text: script }];
  const blocked = checkScriptSimilarity(script, history, { maxMatchRatio: 0.3 });
  assert.equal(blocked.ok, false);
  assert.ok(blocked.ratio > 0.3);

  const ep2 = buildFormatEpisode('step_by_step');
  const allowed = checkScriptSimilarity(getEpisodeFullScript(ep2), history, { maxMatchRatio: 0.3 });
  assert.equal(allowed.ok, true);

  assert.equal(isRepeatedRepProfile('mla:kurnool-137', { postedRepIds: ['mla:kurnool-137'] }, []), true);
  assert.equal(isRepeatedRepProfile('mp:kurnool-18', { postedRepIds: ['mla:kurnool-137'] }, []), false);
});

test('shorts plan cuts 2-3 unique shorts with distinct hooks and parent long video link', () => {
  const ep = buildFormatEpisode('comparison');
  const shorts = buildShortsPlan(ep, [], { longVideoUrl: 'https://youtube.com/watch?v=TEST123' });
  assert.ok(shorts.length >= 2 && shorts.length <= 3);
  const hooks = new Set(shorts.map((s) => s.hook_te));
  assert.equal(hooks.size, shorts.length, 'Each Short must have a unique hook');
  for (const s of shorts) {
    assert.ok(s.caption_te.includes('https://youtube.com/watch?v=TEST123'));
    assert.ok(s.point_te.length > 0);
  }
});

test('publish_youtube_long defaults INCLUDE_DESCRIPTION_SOURCES to true and has no manual hold gate', () => {
  const src = fs.readFileSync('scripts/publish_youtube_long.mjs', 'utf-8');
  assert.ok(src.includes("process.env.INCLUDE_DESCRIPTION_SOURCES !== 'false'"));
  assert.equal(src.includes('HELD_MISSING_CREATOR_NOTE'), false);
});
