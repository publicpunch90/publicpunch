import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildAvvaEpisode,
  calculateAvvaConversion,
  loadAvvaConfig,
  pickAvvaSetting,
  resolveSpeakerVoice,
  validateAvvaNeutrality,
  validateAvvaScript
} from '../scripts/lib/avva_lekka.mjs';
import { ALL_SCENES } from '../scripts/lib/scene_selector.mjs';

test('config/avva_config.json defines ₹4,000 unit with official source, 4 series, 12 settings, 7 expressions, and moods', () => {
  const cfg = loadAvvaConfig();
  assert.equal(cfg.signature_series, 'avva_lekka');
  assert.equal(cfg.unit.amount_inr, 4000);
  assert.ok(/^https:\/\//.test(cfg.unit.source_url));
  assert.deepEqual(Object.keys(cfg.series).sort(), ['avva_adigindi', 'avva_jagratta', 'avva_lekka', 'avva_punch']);
  assert.deepEqual(cfg.settings, [
    'tea_stall', 'bus_stop', 'bank', 'ration_shop', 'farm', 'secretariat',
    'home', 'doorstep', 'village_street', 'school', 'roadside', 'office_queue'
  ]);
  assert.deepEqual(cfg.expressions, ['shocked', 'doubtful', 'laughing', 'angry', 'proud', 'worried', 'sad']);
  assert.deepEqual(cfg.moods, ['normal', 'serious']);
});

test('Avva conversion is calculated deterministically in code with formula and value', () => {
  const conv = calculateAvvaConversion(400000, { unitAmount: 4000 });
  assert.equal(conv.value, 100);
  assert.ok(conv.formula.includes('4,00,000'));
  assert.ok(conv.formula.includes('4,000'));
  assert.ok(conv.formula.includes('100'));

  const yrs = calculateAvvaConversion(48000, { unitAmount: 4000, mode: 'years' });
  assert.equal(yrs.value, 1);
  assert.ok(yrs.formula.includes('÷ 12'));
});

test('avva_lekka builds exact 5-beat signature scene order and registers all 3 Avva scenes', () => {
  for (const sc of ['avva_reaction', 'avva_slate', 'avva_punchline']) {
    assert.ok(ALL_SCENES.includes(sc), `Missing scene ${sc}`);
  }
  const conv = calculateAvvaConversion(80000, { unitAmount: 4000 });
  const ep = buildAvvaEpisode({
    id: 'test_avva_1',
    series: 'avva_lekka',
    title: 'నమూనా లెక్క',
    big_number: '₹80,000',
    big_number_value: 80000,
    avva_conversion: conv,
    avva_line: 'సాధారణ లెక్కలో చూస్తే అర్థమవుతుంది.',
    closing_question: 'ఏ పార్టీ అయినా వివరాలు స్పష్టంగా చూపాలా?'
  });
  assert.deepEqual(
    ep.chapters.map((c) => c.scene),
    ['big_number', 'avva_reaction', 'avva_slate', 'avva_punchline', 'question_ending']
  );
  assert.equal(ep.chapters[1].speaker, 'avva');
  assert.equal(ep.chapters[3].speaker, 'avva');
  assert.equal(ep.chapters[0].speaker, 'narrator');
});

test('dual voice keeps narrator unchanged and falls back to narrator speech bubble when Avva voice is unavailable', () => {
  const narr = resolveSpeakerVoice('narrator', { avvaVoiceAvailable: true });
  assert.equal(narr.voiceMode, 'narrator');
  assert.equal(narr.geminiVoice, 'Alnilam');
  assert.equal(narr.edgeVoice, 'te-IN-MohanNeural');
  assert.equal(narr.speechBubbleFallback, false);

  const avvaOk = resolveSpeakerVoice('avva', { avvaVoiceAvailable: true });
  assert.equal(avvaOk.voiceMode, 'avva_female');
  assert.equal(avvaOk.speechBubbleFallback, false);
  assert.notEqual(avvaOk.edgeVoice, narr.edgeVoice);

  const avvaFallback = resolveSpeakerVoice('avva', { avvaVoiceAvailable: false });
  assert.equal(avvaFallback.voiceMode, 'narrator');
  assert.equal(avvaFallback.speechBubbleFallback, true);
});

test('Avva neutrality validator blocks insults, accusations, and single-party attacks', () => {
  assert.equal(validateAvvaNeutrality('ఏ పార్టీ అధికారంలో ఉన్నా, ప్రతి ఖర్చు వివరాలు చూపాలా?').ok, true);
  assert.equal(validateAvvaNeutrality('చిన్నప్పుడు ఆడిన దొంగ పోలీసు ఆటలా ఉంది.').ok, true);
  assert.equal(validateAvvaNeutrality('వీళ్ళు దొంగలు, ఓటు వేయకండి.').ok, false);
  assert.equal(validateAvvaNeutrality('TDP is worst').ok, false);
  assert.equal(validateAvvaNeutrality('The minister is corrupt').ok, false);

  const badScript = {
    series: 'avva_lekka',
    big_number: '₹40,000',
    avva_conversion: { value: 10, formula: '40000 ÷ 4000 = 10' },
    avva_line: 'ఆ మంత్రి అవినీతిపరుడు!',
    closing_question: 'ఏ పార్టీ అయినా వివరాలు చెప్పాలా?'
  };
  assert.equal(validateAvvaScript(badScript).ok, false);
});

test('settings vary deterministically across all 6 places and reusable Avva templates have no hardcoded pension figures', () => {
  const picked = new Set();
  for (let i = 0; i < 120; i++) picked.add(pickAvvaSetting(`ep_${i}`, i));
  assert.equal(picked.size, 12, `Got settings: ${[...picked].join(',')}`);

  for (const file of ['templates/animated/parts/scenes_avva.js', 'templates/animated/parts/settings.js']) {
    const src = fs.readFileSync(path.resolve(file), 'utf-8');
    assert.equal(/పెన్షన్|pension/i.test(src), false, `Pension wording in ${file}`);
    assert.equal(/\b4000\b|\b4,000\b/.test(src), false, `Hardcoded 4000 unit in ${file}`);
  }
});
