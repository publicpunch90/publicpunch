/**
 * Shared neutrality & accusation policy used by BOTH scripts/lib/script_queue.mjs
 * and scripts/lib/avva_lekka.mjs.
 *
 * Rules:
 *  - Always block explicit voting advice and party praise/attacks.
 *  - Block accusations (corrupt, thief, bribe, దొంగ, అవినీతి, etc.) ONLY when targeted
 *    at a named person, political party, or official title (or listed namedEntity).
 *  - Allow generic folk/idiomatic phrases such as "దొంగ పోలీసు" with no named target.
 */

const PARTY_PATTERNS = [
  /\b(tdp|ysrcp|bjp|jsp|congress|ycp|trs|brs|cpi|cpm|aimim|janasena)\b/i,
  /(టీడీపీ|వైసీపీ|బీజేపీ|జనసేన|కాంగ్రెస్|బిఆర్ఎస్|బీఆర్ఎస్|తెలుగుదేశం|వైఎస్సార్సీపీ)/u
];

const OFFICIAL_ROLE_PATTERNS = [
  /\b(minister|cm|pm|chief minister|prime minister|mla|mp|mlc|collector|sarpanch|commissioner|officer|official|judge|police officer|magistrate|governor|mayor|tah[sz]ildar|vro|mro|si|ci|dsp|sp)\b/i,
  /(మంత్రి|ముఖ్యమంత్రి|ప్రధానమంత్రి|ఎమ్మెల్యే|ఎంపీ|ఎమ్మెల్సీ|కలెక్టర్|సర్పంచ్|అధికారి|కమిషనర్|మేయర్|తహసీల్దార్|వీఆర్ఓ|ఎంఆర్ఓ)/u
];

const VOTE_OR_PARTISAN_PATTERNS = [
  /\b(vote for|don't vote|do not vote|never vote|support (?:tdp|ysrcp|bjp|jsp|congress))\b/i,
  /\b(?:tdp|ysrcp|bjp|jsp|congress|ycp)\s+(?:is\s+)?(?:best|worst|better|worse|corrupt|failed|useless|great|good|bad|scam)\b/i,
  /(?:మెరుగైన పార్టీ|చెత్త పార్టీ|మంచి పార్టీ|ఓటు వేయండి|ఓటు వేయవద్దు|ఓటు వేయకండి|పార్టీకి ఓటు|విఫలమయ్యారు)/u
];

const ACCUSATION_TERMS = [
  /\b(corrupt|corruption|scammer|thief|looted|cheated|betrayed|criminal|bribe|fraudster|guilty of|stole|idiot|stupid|useless|traitor)\b/i,
  /(అవినీతిపరుడు|అవినీతి|దోపిడీ|మోసం చేశారు|మోసగాడు|లంచం|నేరస్తుడు|చేతగాని|మూర్ఖుడు|దొంగలు|దొంగ)/u
];

// Idiomatic / harmless phrases explicitly allowed when no named person/party/official is targeted
const ALLOWED_IDIOMS = [
  /దొంగ\s*పోలీసు/gu
];

function extractCandidateTargetNames(text = '', extraNames = []) {
  const names = new Set((extraNames || []).map((n) => String(n || '').trim()).filter((n) => n.length >= 2));
  const stopWords = new Set([
    'The', 'This', 'That', 'Here', 'There', 'When', 'Where', 'What', 'Who', 'Why', 'How',
    'Public', 'Punch', 'Andhra', 'Pradesh', 'India', 'Government', 'State', 'Sample', 'Avva',
    'Shorts', 'Short', 'Video', 'Bank', 'School', 'Police', 'Road', 'Office', 'Alert', 'Scam'
  ]);
  for (const m of String(text || '').matchAll(/\b[A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})+\b/g)) {
    const parts = m[0].trim().split(/\s+/).filter((w) => !stopWords.has(w));
    if (parts.length > 0) names.add(parts.join(' '));
  }
  return [...names];
}

function hasNamedOrOfficialTarget(windowText = '', targetNames = []) {
  for (const re of PARTY_PATTERNS) {
    if (re.test(windowText)) return 'party';
  }
  for (const re of OFFICIAL_ROLE_PATTERNS) {
    if (re.test(windowText)) return 'official';
  }
  const lower = windowText.toLowerCase();
  for (const name of targetNames) {
    if (name && lower.includes(name.toLowerCase())) return `person (${name})`;
  }
  return '';
}

/**
 * Shared neutrality check.
 * Returns { ok: boolean, issues: string[], reason: string }.
 */
export function checkSharedNeutralityPolicy(text = '', { namedEntities = [] } = {}) {
  const issues = [];
  const raw = String(text || '').trim();
  if (!raw) return { ok: true, issues, reason: '' };

  for (const re of VOTE_OR_PARTISAN_PATTERNS) {
    const m = raw.match(re);
    if (m) {
      issues.push(`Party opinion or voting advice detected: "${m[0]}".`);
      break;
    }
  }

  // Strip explicitly allowed harmless idioms before scanning for targeted accusations
  let scanText = raw;
  for (const idiom of ALLOWED_IDIOMS) {
    scanText = scanText.replace(idiom, ' ');
  }

  const targetNames = extractCandidateTargetNames(scanText, namedEntities);

  // Check sentence-by-sentence so an accusation in one sentence only hits if a target is in that same sentence/context
  const sentences = scanText.split(/(?<=[.?!।])\s+/u).filter(Boolean);
  for (const sentence of sentences) {
    for (const re of ACCUSATION_TERMS) {
      const m = sentence.match(re);
      if (!m) continue;
      const target = hasNamedOrOfficialTarget(sentence, targetNames);
      if (target) {
        issues.push(`Targeted accusation "${m[0]}" against ${target}.`);
        break;
      }
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    reason: issues.join(' | ')
  };
}

/** Safe recursive-descent arithmetic evaluator for derived claims (NO eval / Function!). */
export function evaluateDerivedFormula(formula = '', inputs = {}) {
  const cleanFormula = String(formula || '').trim();
  if (!cleanFormula) throw new Error('Derived claim formula is empty.');

  // Replace named input variables with numeric literals safely
  let expr = cleanFormula;
  const keys = Object.keys(inputs || {}).sort((a, b) => b.length - a.length);
  for (const k of keys) {
    const num = Number(String(inputs[k]).replace(/[,₹\s]/g, ''));
    if (!Number.isFinite(num)) {
      throw new Error(`Derived claim input "${k}" is not a valid finite number.`);
    }
    expr = expr.replace(new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g'), String(num));
  }
  expr = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/,/g, '').replace(/\s+/g, '');

  if (!/^[0-9+\-*/().]+$/.test(expr)) {
    throw new Error(`Unsafe or unsupported characters in derived formula "${formula}" -> "${expr}".`);
  }

  let pos = 0;
  function parseExpr() {
    let val = parseTerm();
    while (pos < expr.length && (expr[pos] === '+' || expr[pos] === '-')) {
      const op = expr[pos++];
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  }
  function parseTerm() {
    let val = parseFactor();
    while (pos < expr.length && (expr[pos] === '*' || expr[pos] === '/')) {
      const op = expr[pos++];
      const rhs = parseFactor();
      if (op === '/') {
        if (rhs === 0) throw new Error('Division by zero in derived claim formula.');
        val /= rhs;
      } else {
        val *= rhs;
      }
    }
    return val;
  }
  function parseFactor() {
    if (expr[pos] === '+') {
      pos++;
      return parseFactor();
    }
    if (expr[pos] === '-') {
      pos++;
      return -parseFactor();
    }
    if (expr[pos] === '(') {
      pos++;
      const val = parseExpr();
      if (expr[pos] !== ')') throw new Error('Unmatched parenthesis in derived formula.');
      pos++;
      return val;
    }
    const start = pos;
    while (pos < expr.length && /[0-9.]/.test(expr[pos])) pos++;
    if (pos === start) throw new Error(`Unexpected token at position ${pos} in formula "${expr}".`);
    const n = Number(expr.slice(start, pos));
    if (!Number.isFinite(n)) throw new Error(`Invalid number in formula "${expr}".`);
    return n;
  }

  const result = parseExpr();
  if (pos !== expr.length || !Number.isFinite(result)) {
    throw new Error(`Invalid derived formula "${formula}".`);
  }
  return result;
}

export const FIXED_DERIVED_CONSTANTS = Object.freeze(new Set([365, 12, 100, 525600]));

const UNIT_MULTIPLIERS = [
  { re: /(crores?|cr\.?|కోట్ల|కోట్లు|కోటి)/iu, factor: 1e7 },
  { re: /(lakhs?|lacs?|లక్షల|లక్షలు|లక్ష)/iu, factor: 1e5 },
  { re: /(thousands?|వేల|వేలు|వేయి)/iu, factor: 1e3 }
];

/** Parse numeric strings with optional Indian unit words (crore/lakh/thousand, కోటి/లక్ష/వేయి). */
export function parseIndianNumberWithUnit(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  const s = String(raw ?? '').trim();
  if (!s) return NaN;
  const m = s.match(/([+-]?\d[\d,]*(?:\.\d+)?)\s*([a-zA-Z\u0C00-\u0C7F.]+)?/u);
  if (!m) return NaN;
  const base = Number(m[1].replace(/,/g, ''));
  if (!Number.isFinite(base)) return NaN;
  const unit = m[2] || '';
  for (const u of UNIT_MULTIPLIERS) {
    if (u.re.test(unit)) return base * u.factor;
  }
  return base;
}

/** Collect every verified numeric value from non-derived claims, including unit-converted values. */
export function extractClaimNumericSet(claims = []) {
  const vals = [];
  for (const c of claims || []) {
    if (!c || c.type === 'derived') continue;
    if (c.value !== undefined && c.value !== null && c.value !== '') {
      const n = parseIndianNumberWithUnit(c.unit ? `${c.value} ${c.unit}` : c.value);
      if (Number.isFinite(n)) vals.push(n);
    }
    const text = `${c.text || ''} ${c.source_quote || ''}`;
    for (const m of text.matchAll(/(\d[\d,]*(?:\.\d+)?)(?:\s*(crores?|cr\.?|lakhs?|lacs?|thousands?|కోట్ల|కోట్లు|కోటి|లక్షల|లక్షలు|లక్ష|వేల|వేలు|వేయి))?/giu)) {
      const base = Number(m[1].replace(/,/g, ''));
      if (!Number.isFinite(base)) continue;
      vals.push(base);
      const unit = m[2] || '';
      if (unit) {
        for (const u of UNIT_MULTIPLIERS) {
          if (u.re.test(unit)) {
            vals.push(base * u.factor);
            break;
          }
        }
      }
    }
  }
  return vals;
}

function approxEqual(a, b) {
  return Math.abs(a - b) <= Math.max(0.01, Math.abs(b) * 1e-4);
}

function getAssumptionEntries(assumptions) {
  const out = [];
  if (Array.isArray(assumptions)) {
    for (const a of assumptions) {
      if (!a || typeof a !== 'object') continue;
      const key = String(a.key || a.name || '').trim();
      const val = parseIndianNumberWithUnit(a.value);
      const label = String(a.label || a.note || a.reason || a.description || '').trim();
      if (Number.isFinite(val) && label) out.push({ key, value: val, label });
    }
  } else if (assumptions && typeof assumptions === 'object') {
    for (const [k, v] of Object.entries(assumptions)) {
      if (v && typeof v === 'object') {
        const val = parseIndianNumberWithUnit(v.value);
        const label = String(v.label || v.note || v.reason || v.description || '').trim();
        if (Number.isFinite(val) && label) out.push({ key: k, value: val, label });
      }
    }
  }
  return out;
}

/** Validate that every derived input matches a verified claim, config pension unit, fixed constant, or labelled assumption. */
export function validateDerivedInputs(claim = {}, { claims = [], pensionUnit = 4000, assumptions = [] } = {}) {
  const inputs = claim.inputs || {};
  const claimVals = extractClaimNumericSet(claims);
  const labelledAssumptions = getAssumptionEntries(assumptions);

  for (const [k, rawVal] of Object.entries(inputs)) {
    const num = parseIndianNumberWithUnit(rawVal);
    if (!Number.isFinite(num)) {
      return { ok: false, reason: `Derived input "${k}" is not a valid finite number.` };
    }
    if (FIXED_DERIVED_CONSTANTS.has(num)) continue;
    if (Number.isFinite(pensionUnit) && pensionUnit > 0 && approxEqual(num, pensionUnit)) continue;
    if (claimVals.some((cv) => approxEqual(num, cv))) continue;
    if (labelledAssumptions.some((a) => (!a.key || a.key === k) && approxEqual(num, a.value))) continue;

    return {
      ok: false,
      reason: `Derived input "${k}=${num}" does not match any verified claim, config pension unit (${pensionUnit}), fixed constant (365/12/100/525600), or labelled assumption.`
    };
  }
  return { ok: true };
}

/** Validate a derived claim: formula + verified inputs + code calculation + stated rounding. */
export function validateDerivedClaim(claim = {}, context = null) {
  if (claim?.type !== 'derived') return { ok: true, isDerived: false };
  if (!String(claim.formula || '').trim()) {
    return { ok: false, isDerived: true, reason: 'Derived claim missing "formula".' };
  }
  if (!claim.inputs || typeof claim.inputs !== 'object' || Object.keys(claim.inputs).length === 0) {
    return { ok: false, isDerived: true, reason: 'Derived claim missing "inputs" object.' };
  }

  // Convert crore/lakh/thousand inputs in code before verifying/evaluating
  const normalizedInputs = {};
  for (const [k, rawVal] of Object.entries(claim.inputs)) {
    const n = parseIndianNumberWithUnit(rawVal);
    if (!Number.isFinite(n)) {
      return { ok: false, isDerived: true, reason: `Derived claim input "${k}" is not a valid finite number.` };
    }
    normalizedInputs[k] = n;
  }

  if (context && Array.isArray(context.claims)) {
    const inCheck = validateDerivedInputs({ ...claim, inputs: normalizedInputs }, context);
    if (!inCheck.ok) {
      return { ok: false, isDerived: true, reason: inCheck.reason };
    }
  }

  const expected = parseIndianNumberWithUnit(claim.value);
  if (!Number.isFinite(expected)) {
    return { ok: false, isDerived: true, reason: 'Derived claim missing numeric "value".' };
  }

  let computed;
  try {
    computed = evaluateDerivedFormula(claim.formula, normalizedInputs);
  } catch (err) {
    return { ok: false, isDerived: true, reason: err.message };
  }

  const rounding = String(claim.rounding || 'exact').toLowerCase();
  let roundedComputed = computed;
  let tol = 0.01;
  if (rounding === 'round' || rounding === 'integer') {
    roundedComputed = Math.round(computed);
    tol = 0.001;
  } else if (rounding === 'floor') {
    roundedComputed = Math.floor(computed);
    tol = 0.001;
  } else if (rounding === 'ceil') {
    roundedComputed = Math.ceil(computed);
    tol = 0.001;
  } else if (rounding === 'to1') {
    roundedComputed = Number(computed.toFixed(1));
    tol = 0.001;
  } else if (rounding === 'to2') {
    roundedComputed = Number(computed.toFixed(2));
    tol = 0.001;
  }

  if (Math.abs(roundedComputed - expected) > tol) {
    return {
      ok: false,
      isDerived: true,
      computed,
      roundedComputed,
      expected,
      reason: `Derived claim mismatch: formula "${claim.formula}" gives ${computed.toFixed(4)} (rounded=${roundedComputed}, mode=${rounding}), expected ${expected}.`
    };
  }

  return { ok: true, isDerived: true, computed, roundedComputed, expected };
}
