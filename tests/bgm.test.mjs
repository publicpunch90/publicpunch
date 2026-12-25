import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BGM_TRACKS, selectBgmTrack, resolveBgmPath } from '../scripts/lib/bgm.mjs';

test('all 3 CC BY 4.0 BGM MP3 files exist on disk and are valid (> 1 MB)', () => {
  for (const track of Object.values(BGM_TRACKS)) {
    const full = resolveBgmPath(track);
    assert.ok(full, `Missing BGM file for ${track.id}`);
    const size = fs.statSync(full).size;
    assert.ok(size > 1_000_000, `BGM file ${track.file} unexpectedly small (${size} bytes).`);
    assert.ok(track.credit.includes('Kevin MacLeod'));
    assert.ok(track.credit.includes('CC BY 4.0'));
  }
});

test('selectBgmTrack picks the right mood track based on content', () => {
  assert.equal(selectBgmTrack({ fact_id: 'acc_14_ap_debt_per_citizen' }).id, 'division');
  assert.equal(selectBgmTrack({ headline_te: 'ఏపీ బడ్జెట్‌లో ₹17.89 అప్పుల చెల్లింపు' }).id, 'division');
  assert.equal(selectBgmTrack({ slot: 'long_district' }).id, 'the_complex');
  assert.equal(selectBgmTrack({ slot: 'long_deep_dive' }).id, 'the_complex');
  assert.equal(selectBgmTrack({ slot: 'town_receipt' }).id, 'the_complex');
  assert.equal(selectBgmTrack({ slot: 'meet_mp' }).id, 'unanswered_questions');
  assert.equal(selectBgmTrack({ slot: 'mla_vote' }).id, 'unanswered_questions');
  assert.equal(selectBgmTrack({ slot: '1pm', headline_te: 'కొల్లేరు సరస్సు విశేషాలు' }).id, 'unanswered_questions');
});
