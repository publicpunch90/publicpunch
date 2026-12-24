import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isStrictlyAllowedLicense,
  isImageRelevantAndClean,
  decodeImageDimensions,
  fetchStrictBackgroundImage
} from '../scripts/lib/image_pipeline.mjs';
import { validatePhotoReference, validatePayload } from '../scripts/lib/validator.mjs';
import {
  buildFactCheckPayload,
  buildMlaVotePayload,
  buildTownReceiptPayload,
  buildVillageNextPayload
} from '../scripts/collect_district.mjs';

const SAMPLE_DISTRICT = {
  name_en: 'Kurnool',
  name_te: 'కర్నూలు',
  source_url: 'https://en.wikipedia.org/wiki/Kurnool_district',
  fetched_at: '2026-12-24',
  constituencies: [
    {
      constituency_no: '137',
      name_en: 'Kurnool',
      name_te: 'కర్నూలు',
      mla_en: 'T. G. Bharath',
      mla_te: 'టి. జి. భరత్',
      party: 'TDP',
      city: 'Kurnool',
      source_url: 'https://en.wikipedia.org/wiki/Kurnool_Assembly_constituency',
      fetched_at: '2026-12-24',
      villages: ['Kurnool', 'Orvakal']
    }
  ],
  works: []
};

test('strict license allows only CC0, public domain, CC BY, CC BY-SA', () => {
  assert.equal(isStrictlyAllowedLicense('CC0'), true);
  assert.equal(isStrictlyAllowedLicense('Public Domain'), true);
  assert.equal(isStrictlyAllowedLicense('CC BY 4.0'), true);
  assert.equal(isStrictlyAllowedLicense('CC BY-SA 3.0'), true);
  assert.equal(isStrictlyAllowedLicense('CC BY-NC 4.0'), false);
  assert.equal(isStrictlyAllowedLicense('CC BY-ND 4.0'), false);
  assert.equal(isStrictlyAllowedLicense('GODL-India'), false);
  assert.equal(isStrictlyAllowedLicense('All rights reserved'), false);
});

test('image filter rejects logos, maps, portraits, and AI images', () => {
  assert.equal(isImageRelevantAndClean('Konda Reddy Fort Kurnool dusk', 'Kurnool'), true);
  assert.equal(isImageRelevantAndClean('Kurnool district map', 'Kurnool'), false);
  assert.equal(isImageRelevantAndClean('Kurnool Municipal logo', 'Kurnool'), false);
  assert.equal(isImageRelevantAndClean('Leader portrait Kurnool', 'Kurnool'), false);
  assert.equal(isImageRelevantAndClean('Kurnool AI-generated skyline', 'Kurnool'), false);
  assert.equal(isImageRelevantAndClean('Random unrelated beach', 'Kurnool'), false);
});

test('decodeImageDimensions parses PNG header and rejects corrupt bytes', () => {
  const png = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png, 0);
  png.writeUInt32BE(1280, 16);
  png.writeUInt32BE(720, 20);
  assert.deepEqual(decodeImageDimensions(png), { format: 'png', width: 1280, height: 720 });
  assert.equal(decodeImageDimensions(Buffer.from('not an image')), null);
});

test('no-image case: tries Commons -> Wikipedia -> Openverse then returns null', async () => {
  const order = [];
  const res = await fetchStrictBackgroundImage(['Kurnool'], 'data/unused.jpg', {
    providers: {
      commons: async () => { order.push('commons'); return null; },
      wikipedia: async () => { order.push('wikipedia'); return null; },
      openverse: async () => { order.push('openverse'); return null; }
    }
  });
  assert.equal(res, null);
  assert.deepEqual(order, ['commons', 'wikipedia', 'openverse']);
});

test('photo reference check fails closed when no real photo is behind copy', () => {
  assert.equal(
    validatePhotoReference({ summary_te: 'ఈ ఫోటోలో కర్నూలు కనిపిస్తుంది.', has_bg_photo: false }).ok,
    false
  );
  assert.equal(
    validatePhotoReference({ summary_te: 'ఈ ఫోటోలో కర్నూలు కనిపిస్తుంది.', has_bg_photo: true }).ok,
    true
  );
  assert.equal(
    validatePhotoReference({ summary_te: 'మీ ఊరికి ₹1 కోటి ఓటు వేయండి.', has_bg_photo: false }).ok,
    true
  );
});

test('no-data cases: fact_check and town_receipt skip cleanly with no filler', () => {
  const fc = buildFactCheckPayload(SAMPLE_DISTRICT, { postedFactChecks: [] }, '24 డిసెంబర్ 2026');
  assert.equal(fc.payload, null);
  assert.ok(fc.skipReason.includes('No verified record'));

  const tr = buildTownReceiptPayload(SAMPLE_DISTRICT, { postedWorks: [] }, '24 డిసెంబర్ 2026');
  assert.equal(tr.payload, null);
  assert.ok(tr.skipReason.includes('No verified works'));
});

test('village_next asks viewers to comment when no village was requested', () => {
  const vn = buildVillageNextPayload(SAMPLE_DISTRICT, '24 డిసెంబర్ 2026', { topVillage: '', topCount: 0 });
  assert.equal(vn.payload.slot, 'village_next');
  assert.ok(vn.payload.summary_te.includes('కామెంట్'));
  assert.equal(validatePayload(vn.payload, { allowedRecord: vn.payload.allowed_record }).ok, true);
});

test('mla_vote builds clean A/B/C vote payload passing fail-closed validation', () => {
  const mv = buildMlaVotePayload(SAMPLE_DISTRICT, { districtIndex: 0, constituencyIndex: 0 }, '24 డిసెంబర్ 2026');
  assert.equal(mv.payload.slot, 'mla_vote');
  assert.ok(mv.payload.sub_stat_te.includes('A) రోడ్లు'));
  assert.equal(validatePayload(mv.payload, { allowedRecord: mv.payload.allowed_record }).ok, true);
});
