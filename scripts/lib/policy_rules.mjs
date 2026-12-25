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

/** Validate a derived claim: formula + verified inputs + code calculation + stated rounding. */
export function validateDerivedClaim(claim = {}) {
  if (claim?.type !== 'derived') return { ok: true, isDerived: false };
  if (!String(claim.formula || '').trim()) {
    return { ok: false, isDerived: true, reason: 'Derived claim missing "formula".' };
  }
  if (!claim.inputs || typeof claim.inputs !== 'object' || Object.keys(claim.inputs).length === 0) {
    return { ok: false, isDerived: true, reason: 'Derived claim missing "inputs" object.' };
  }
  const expected = Number(String(claim.value ?? '').replace(/[,₹\s]/g, ''));
  if (!Number.isFinite(expected)) {
    return { ok: false, isDerived: true, reason: 'Derived claim missing numeric "value".' };
  }

  let computed;
  try {
    computed = evaluateDerivedFormula(claim.formula, claim.inputs);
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
