import fs from 'node:fs';
import path from 'node:path';
import { validatePayload } from './lib/validator.mjs';
import { sendOpsAlert } from './lib/ops_alert.mjs';

const latestPath = path.resolve('data/latest_go.json');

if (!fs.existsSync(latestPath)) {
  console.log('No data/latest_go.json to validate. Exiting cleanly.');
  process.exit(0);
}

const payload = JSON.parse(fs.readFileSync(latestPath, 'utf-8'));
const result = validatePayload(payload, {
  allowedRecord: payload.allowed_record || null
});

if (!result.ok) {
  const msg = `Validation failed (fail-closed): ${result.errors.join(' | ')}`;
  console.error(msg);
  await sendOpsAlert(`❌ Public Punch: ${msg}`);
  process.exit(1);
}

console.log(`Validation passed for slot="${payload.slot || 'rep_episode'}".`);
