import fs from 'node:fs';
import path from 'node:path';

export const AUDIT_LOG_PATH = path.resolve('data/audit_sources.json');

/** Load the internal audit ledger array from disk. */
export function loadAuditLog(filePath = AUDIT_LOG_PATH) {
  try {
    if (!fs.existsSync(filePath)) return [];
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Upsert an internal-audit-only record by `content_id`.
 * Keeps entries sorted newest-first with zero duplicate `content_id`s.
 */
export function recordAuditEntry(
  { content_id, format, title_te = '', verified_date = '', published_at = '', audit_sources = [] },
  filePath = AUDIT_LOG_PATH
) {
  if (!content_id) {
    throw new Error('recordAuditEntry requires a non-empty content_id.');
  }

  const now = new Date().toISOString();
  const list = loadAuditLog(filePath);
  const existingIdx = list.findIndex((e) => e.content_id === content_id);
  const existing = existingIdx >= 0 ? list[existingIdx] : null;

  const entry = {
    content_id: String(content_id),
    format: String(format || existing?.format || 'short_reel'),
    title_te: String(title_te || existing?.title_te || ''),
    verified_date: String(verified_date || existing?.verified_date || now.slice(0, 10)),
    published_at: String(published_at || existing?.published_at || now),
    audit_sources: Array.isArray(audit_sources) && audit_sources.length > 0
      ? audit_sources.map((s) =>
          typeof s === 'string'
            ? { label: s, url: '', claims: '' }
            : { label: String(s.label || ''), url: String(s.url || ''), claims: String(s.claims || '') }
        )
      : existing?.audit_sources || []
  };

  if (existingIdx >= 0) {
    list[existingIdx] = entry;
  } else {
    list.push(entry);
  }

  list.sort((a, b) => String(b.published_at || b.verified_date || '').localeCompare(String(a.published_at || a.verified_date || '')));
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(list, null, 2)}\n`);
  return entry;
}
