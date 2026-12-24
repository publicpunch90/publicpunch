/** Send operational alerts (failures, skips, token warnings) to a private Telegram chat. */
export async function sendOpsAlert(message) {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const opsChatId = process.env.TELEGRAM_OPS_CHAT_ID?.trim();
  if (!token || !opsChatId) {
    console.log(`[OPS ALERT] ${message}`);
    return false;
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: opsChatId,
        text: String(message).slice(0, 3500)
      })
    });
    return res.ok;
  } catch (err) {
    console.log(`Failed to send ops alert: ${err.message}`);
    return false;
  }
}

/** Warn via private Telegram chat if the Instagram access token expires within 10 days. */
export async function checkInstagramTokenExpiry(warnDays = 10) {
  const igToken = process.env.IG_ACCESS_TOKEN?.trim();
  if (!igToken) return { ok: true, skipped: true };

  // Support explicit IG_TOKEN_EXPIRES_AT (ISO date, e.g. 2027-02-21) without requiring app secret
  const envExpiry = process.env.IG_TOKEN_EXPIRES_AT?.trim();
  let expiresAtMs = envExpiry ? Date.parse(envExpiry) : NaN;

  if (!Number.isFinite(expiresAtMs)) {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/debug_token?input_token=${encodeURIComponent(igToken)}&access_token=${encodeURIComponent(igToken)}`
    ).catch(() => null);
    if (res?.ok) {
      const json = await res.json();
      const expSec = Number(json?.data?.expires_at || 0);
      if (expSec > 0) {
        expiresAtMs = expSec * 1000;
      }
    }
  }

  if (!Number.isFinite(expiresAtMs)) {
    return { ok: true, unknown: true };
  }

  const daysLeft = Math.floor((expiresAtMs - Date.now()) / (1000 * 60 * 60 * 24));
  if (daysLeft <= warnDays) {
    const expiryDate = new Date(expiresAtMs).toISOString().slice(0, 10);
    await sendOpsAlert(
      `⚠️ Public Punch: Instagram access token expires in ${daysLeft} day(s) (${expiryDate}). Refresh IG_ACCESS_TOKEN in GitHub Secrets.`
    );
    return { ok: true, warning: true, daysLeft, expiryDate };
  }

  return { ok: true, warning: false, daysLeft };
}
