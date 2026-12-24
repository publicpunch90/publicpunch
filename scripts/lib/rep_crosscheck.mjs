const USER_AGENT = 'PublicPunchCivicBot/1.0 (https://github.com/publicpunch90/publicpunch)';

/**
 * Cross-check an MP/MLA name against its Wikipedia source page.
 * Returns { ok: boolean, reason?: string, sourceLabel: 'Wikipedia' }.
 */
export async function crossCheckRepresentative(rep) {
  const wikiTitle = rep.wiki_title || rep.name_en;
  if (!wikiTitle) {
    return { ok: false, reason: 'Missing wiki_title / name_en', sourceLabel: 'Wikipedia' };
  }

  try {
    const res = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(wikiTitle)}`,
      { headers: { 'User-Agent': USER_AGENT } }
    );
    if (!res.ok) {
      return { ok: false, reason: `Wikipedia HTTP ${res.status} for "${wikiTitle}"`, sourceLabel: 'Wikipedia' };
    }
    const data = await res.json();
    const hay = `${data.title || ''} ${data.extract || ''}`.toLowerCase();
    const lastToken = String(rep.name_en || '')
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 3)
      .slice(-1)[0];

    if (lastToken && !hay.includes(lastToken)) {
      return {
        ok: false,
        reason: `Name mismatch: "${rep.name_en}" not confirmed on Wikipedia page "${data.title}".`,
        sourceLabel: 'Wikipedia'
      };
    }

    return {
      ok: true,
      sourceLabel: 'Wikipedia',
      sourceUrl: data.content_urls?.desktop?.page || rep.source_url,
      extract: data.extract || ''
    };
  } catch (err) {
    return { ok: false, reason: err.message, sourceLabel: 'Wikipedia' };
  }
}
