import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildCleanTitleTe,
  validateCoverRules,
  buildCoverDataFromPayload
} from '../scripts/lib/cover_meta.mjs';

test('buildCleanTitleTe stays under 60 chars and never cuts mid-word', () => {
  const long = 'ఆంధ్రప్రదేశ్ ప్రభుత్వ అప్పు మరియు ఎంపీ ఎమ్మెల్యే సర్పంచ్ జీతభత్యాల పూర్తి వివరాల నివేదిక';
  const res = buildCleanTitleTe(long, 60);
  assert.ok(res.length <= 60);
  assert.ok(long.startsWith(res));
  assert.ok(long[res.length] === ' ' || res.length === long.length, 'Title must end cleanly at a word boundary.');
});

test('validateCoverRules enforces max 5 words, town visible, no arrows/fakes, differs from title', () => {
  assert.equal(
    validateCoverRules({ town: 'కర్నూలు', headline: 'ఒక కోటి ఏ పని?' }, 'కర్నూలులో ఒక కోటి ఏ పనికి?').ok,
    true
  );
  assert.equal(
    validateCoverRules({ town: 'కర్నూలు', headline: 'ఒకటి రెండు మూడు నాలుగు ఐదు ఆరు' }, 'వేరే టైటిల్').ok,
    false
  );
  assert.equal(
    validateCoverRules({ town: '', headline: 'ఒక కోటి' }, 'వేరే టైటిల్').ok,
    false
  );
  assert.equal(
    validateCoverRules({ town: 'కర్నూలు', headline: 'ఒక కోటి' }, 'ఒక కోటి').ok,
    false
  );
  assert.equal(
    validateCoverRules({ town: 'కర్నూలు', headline: 'SHOCKING ఎంపీ జీతం' }, 'టైటిల్').ok,
    false
  );
});

test('buildCoverDataFromPayload picks correct mode and disables portraits on pay figures', () => {
  const vote = buildCoverDataFromPayload({ slot: 'mla_vote', district_te: 'కర్నూలు', headline_te: 'కర్నూలు ఓటు' });
  assert.equal(vote.mode, 'abc_boxes');
  assert.equal(vote.boxes.length, 3);

  const mp = buildCoverDataFromPayload({ slot: 'meet_mp', district_te: 'కర్నూలు', headline_te: 'కర్నూలు ఎంపీ' });
  assert.equal(mp.mode, 'number_contrast');
  assert.equal(mp.allow_portrait, false);
  assert.equal(mp.has_bg_photo, false);

  const fact2 = buildCoverDataFromPayload({ slot: '1pm', district_te: 'కాకినాడ', headline_te: '24 మడ చెట్లు 120 పక్షుల జాతులు' });
  assert.equal(fact2.badge_tag, 'కాకినాడ');
  assert.equal(fact2.big_num, '24');
  assert.equal(fact2.contrast_num, '120');

  const fact0 = buildCoverDataFromPayload({ slot: '1pm', district_te: 'అమరావతి', headline_te: 'అమరావతి విశేషాలు' });
  assert.equal(fact0.badge_tag, 'అమరావతి');
  assert.equal(fact0.line1, 'అమరావతి');
});

test('vertical_cover.html keeps text inside center 1080x1080 safe square', () => {
  const html = fs.readFileSync('templates/vertical_cover.html', 'utf-8');
  assert.ok(html.includes('top: 420px;'));
  assert.ok(html.includes('height: 1080px;'));
});
