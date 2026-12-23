# Public Punch — Automated Civic Transparency Engine

## Vision & Problem
Government data in India (daily Government Orders, budget releases, MP/MLA funds, and monthly state accounts) is publicly available but buried inside clunky portals and hard-to-read PDFs. **Public Punch** turns raw public government records into clean, neutral, **Telugu-only hook-driven** social media cards (`1080x1350`) with real city/town photo backgrounds—making it effortless for citizens in Andhra Pradesh (and later Telangana) to understand where public money is sanctioned and spent.

## Live Channels
- **Telegram:** [`@publicpunch90`](https://t.me/publicpunch90) — Image-only posts (no caption text).
- **Instagram:** `@publicpunch90` — Image + Telugu-only hook caption (`మీకు తెలుసా?` style) via Meta Graph API `v21.0`.
- **Repository:** `https://github.com/publicpunch90/publicpunch` (local Git configured to `publicpunch90`, separate from global Git account).

---

## Core Principles
- **100% Automated & $0/month Stack:** Built on GitHub Actions, Playwright, Gemini API (free tier), Wikipedia/Wikimedia Commons (free city/town photos), HTML/CSS card rendering, `imgbb`, Telegram Bot API, and Instagram Graph API—zero paid SaaS tools.
- **Strictly Neutral & Non-Partisan:** Zero political commentary or opinion. Equal factual coverage with exact official numbers, GO numbers / constituency details, dates, and official source links on every card.
- **Telugu-First Public Hook:** Cards use **Telugu-only** text (`Noto Sans Telugu`) led by a short, engaging factual hook (e.g., `మీకు తెలుసా? 🤔`) to grab attention without sensationalism or bias.
- **Accuracy Guardrails:**
  - *Sanction ≠ Cash Spent Today:* Clearly label orders as sanctioned/released rather than same-day cash outflow.
  - *Watch for Revalidations:* Distinguish fresh allocations from revalidations of older pending bills.
  - *Never Guess Digits:* Skip any GO where the exact rupee amount isn't clearly verified.

---

## Architecture & Pipeline

```text
AP GOIR (goir.ap.gov.in)
        │
        ▼
scripts/fetch_ap_goir.mjs   ──► Playwright dismisses #startupPopup, clicks #BtnSearch,
                                filters spending keywords, deduplicates via data/seen_gos.json,
                                downloads PDF via javascript:downloadFile(...)
        │
        ▼
Gemini (gemini-3.5-flash-lite) ► OCR (digital + scanned PDFs) + strict JSON +
                                Telugu hook, headline, summary, and city/town name
        │
        ▼
scripts/fetch_city_bg.mjs   ──► Fetches real city/town photo from Wikipedia/Wikimedia Commons
                                (free, no API key) → data/bg_image.jpg
                                (falls back to Gemini image model only if billing is enabled)
        │
        ▼
scripts/render_card.mjs     ──► Injects data/latest_go.json (sample only with --sample)
                                + background image into templates/go_card.html (1080x1350)
                                → output/card.png (skips cleanly if latest_go.json missing)
        │
        ▼
scripts/publish.mjs         ──► Telegram: sends output/card.png only (no caption)
                                Instagram: uploads PNG to imgbb → Graph API v21.0 /media →
                                polls status_code=FINISHED → /media_publish with Telugu caption
```

---

## Project Structure

| Path | Purpose |
| --- | --- |
| `scripts/fetch_ap_goir.mjs` | Scrapes `goir.ap.gov.in`, downloads candidate spending PDFs, extracts structured Telugu JSON via `gemini-3.5-flash-lite`, and triggers city background download. |
| `scripts/fetch_city_bg.mjs` | Free ($0/month, no API key) city/town/landmark photo fetcher using Wikipedia's `pageimages` API. |
| `scripts/render_card.mjs` | Deletes any old `output/card.png`, reads `data/latest_go.json` (uses `data/sample_data.json` only with `--sample`), auto-fetches `cardData.city` background if missing, and renders `templates/go_card.html` at `1080x1350`. Exits `0` without rendering if `latest_go.json` is missing. |
| `scripts/publish.mjs` | Publishes `output/card.png` to Telegram (image-only) and Instagram (Telugu hook caption via `imgbb` + Graph API `v21.0` with media processing polling). Exits `0` without publishing if `data/latest_go.json` is missing (no sample fallback). |
| `templates/go_card.html` | Dark frosted-glass Telugu-only card layout (`Inter` + `Noto Sans Telugu`) over full-bleed city/town photo background with `PUBLIC PUNCH` branding. |
| `data/sample_data.json` | Sample JSON used **only** when running `npm run demo` (`node scripts/render_card.mjs --sample`). |
| `data/latest_go.json` | Active card payload (gitignored). |
| `data/seen_gos.json` | Deduplication list of already-processed GOs (tracked in Git and committed back by GitHub Actions after a successful run). |
| `data/bg_image.jpg` / `.png` | Active city/town background photo (gitignored). |
| `output/card.png` | Final rendered `1080x1350` PNG card (gitignored; uploaded as a GitHub Actions artifact). |
| `.github/workflows/generate_cards.yml` | Daily automation workflow (`30 14 * * *` UTC / **8:00 PM IST**) + manual `workflow_dispatch`. |

---

## Key Technical Notes & Gotchas

### Gemini API
- **Text/PDF model:** `gemini-3.5-flash-lite` (used because `gemini-2.5-flash` returns HTTP `404` for new API keys).
- **Image generation:** `gemini-3.1-flash-lite-image` returns HTTP `429` (`free_tier_requests limit: 0`) on the free tier. Because of this, `fetch_city_bg.mjs` uses Wikipedia/Wikimedia Commons by default so the stack stays `$0/month`. Gemini image generation remains wired in as a fallback if billing is ever enabled (configurable via `GEMINI_IMAGE_MODEL`).

### Data Source (100% Cloud — GitHub Actions)
- **Default (`npm run fetch` → `scripts/fetch_ap_funds_feed.mjs`):** Fetches fresh Andhra Pradesh public spending/sanction/allocation/MPLADS items from Google News RSS (never geo-blocked on GitHub Actions US/EU cloud IPs), deduplicates via `data/seen_gos.json`, verifies exact rupee amounts with `gemini-3.5-flash-lite`, generates Telugu-only hook JSON, and fetches the city/town background photo via Wikipedia/Wikimedia Commons.
- **Optional local AP GOIR (`npm run fetch:goir` → `scripts/fetch_ap_goir.mjs`):** Scrapes `goir.ap.gov.in` directly when run from an Indian IP (kept as an optional backup because AP GOIR drops GitHub Actions' non-India Azure IPs).

### Meta / Instagram Graph API
- Requires a **Professional (Creator or Business)** Instagram account linked to a **Facebook Page** (`Public Punch`).
- On Facebook's **New Pages Experience / Business Portfolio**, `me/accounts` returns `[]` unless **`business_management`** is included alongside:
  - `instagram_basic`
  - `instagram_content_publish`
  - `pages_show_list`
  - `pages_read_engagement`
- **`IG_USER_ID`** must be the **numeric** Instagram Business Account ID (`1784...`), not the username.
- **`publish.mjs`** polls `/{creation_id}?fields=status_code` until `FINISHED` before calling `/media_publish` so larger photo-background PNGs don't fail with error `2207027` ("media is not ready").
- **Token expiry:** Long-lived User Access Tokens expire after **60 days** (current extended token expires **February 21, 2027**). Refresh it in Meta's Access Token Debugger before expiry and update the `IG_ACCESS_TOKEN` GitHub Secret.

---

## GitHub Secrets Configuration
Add all 6 secrets in **Repository → Settings → Secrets and variables → Actions**:

| Secret Name | Required For | Notes |
| --- | --- | --- |
| `GEMINI_API_KEY` | Fetch & Summarize | Google AI Studio API key (`gemini-3.5-flash-lite`). |
| `TELEGRAM_BOT_TOKEN` | Telegram | Bot token from `@BotFather`. Bot must be **Admin** with **Post Messages** enabled in the channel. |
| `TELEGRAM_CHAT_ID` | Telegram | `@publicpunch90` (or numeric `-100...` ID for private channels). |
| `IMGBB_API_KEY` | Instagram | Free API key from [api.imgbb.com](https://api.imgbb.com/) for temporary public PNG hosting. |
| `IG_USER_ID` | Instagram | Numeric Instagram Business/Creator Account ID (starts with `1784...`). |
| `IG_ACCESS_TOKEN` | Instagram | Long-lived (60-day) Meta User Access Token with the 5 permissions above. |

Any platform whose secrets are omitted is skipped cleanly without failing the workflow.

> **Security:** Never commit API keys, tokens, `.env`, `data/latest_go.json`, `data/bg_image.*`, or `output/` to Git. All of these are listed in `.gitignore`. `data/seen_gos.json` is intentionally tracked so GitHub Actions never reposts duplicate GOs.

---

## Local Testing (PowerShell)

Use `;` (not `&&`) in Windows PowerShell 5.1:

```powershell
# 1. Install dependencies & Playwright Chromium
npm install; npx playwright install chromium

# 2. Fetch a real city/town photo (optional standalone test)
node scripts/fetch_city_bg.mjs "Kurnool"

# 3. Render sample card explicitly (--sample flag; never publishes)
npm run demo

# 4. Run live AP GOIR fetch + render (uses data/latest_go.json only)
$env:GEMINI_API_KEY="YOUR_KEY"; npm run fetch; npm run render

# 5. Publish to Telegram (image-only)
$env:TELEGRAM_BOT_TOKEN="YOUR_TOKEN"; $env:TELEGRAM_CHAT_ID="@publicpunch90"; npm run publish

# 6. Publish to Instagram (Telugu hook caption)
$env:IG_USER_ID="YOUR_NUMERIC_ID"; $env:IG_ACCESS_TOKEN="YOUR_TOKEN"; $env:IMGBB_API_KEY="YOUR_KEY"; npm run publish
```

### GitHub Actions Schedule
- **Automatic:** Runs daily at **8:00 PM IST** (`30 14 * * *` UTC) with `permissions: contents: write` and a `concurrency` group (`daily-civic-card`).
- **Manual test:** **Actions → Daily Civic Card Generator → Run workflow**.
- After a successful publish step, the workflow commits and pushes `data/seen_gos.json` (only if it exists and changed), then uploads `output/card.png` as the `daily-civic-card` artifact.

---

## Data Sources

### Phase 1 — Live Now
- **AP GOIR (`goir.ap.gov.in`):** Daily `G.O.Rt.` (routine sanctions, protocol/event bills, BROs) and `G.O.Ms.` (major policy/scheme orders). Key departments include **General Administration (Protocol & Claims)**, **Finance (`FMU-GAD-I`)**, **Legislature Secretariat**, and **I&PR**.
- **MPLADS Showcase (Tested Manually):** Kurnool Lok Sabha MP (**Bastipati Nagaraju**) Telugu hook card rendered with a dusk **Konda Reddy Fort, Kurnool** background and published live to Telegram & Instagram (`₹4.5 కోట్లు` spent out of `₹17.1 కోట్లు` allocated, ~26.3%).

### Phase 2 — Planned (High-Reliability Structured Feeds)
- **Automated MPLADS / eSAKSHI (`mplads.gov.in`):** Weekly MP Constituency Report Cards across all AP (and TG) constituencies.
- **CAG Monthly Key Indicators (AP & Telangana):** Monthly budget vs. actual spending summaries by sector and Major Head.
- **AP Finance Budget Volumes & Supplementary Estimates (`apfinance.gov.in`):** Major Heads `2011` (Legislature), `2013` (Council of Ministers), `2070` (Protocol Directorate), and `2052` (Secretariat).
- **Telangana Expansion:** `goir.telangana.gov.in`, `ifmis.telangana.gov.in`, and CAG Telangana State Accounts.

---

## Monetization Direction (Long-Term)
Treat as a **public-interest media + data brand**, not a consumer paywall:
- **Primary:** YouTube Shorts / Instagram reach → AdSense, neutral brand sponsorships (fintech, ed-tech, insurance), and audience memberships.
- **Higher Margin (B2B):** Clean, structured AP/TG GO and constituency datasets (CSV/API/custom reports) for regional newsrooms, researchers, and analysts.

---

## Completed & Immediate Backlog
- [x] Configure isolated Git account (`publicpunch90`) on local machine without affecting global Git config.
- [x] Build automated AP GOIR scraper (`#startupPopup` + `#BtnSearch` + `javascript:downloadFile`).
- [x] Integrate `gemini-3.5-flash-lite` OCR + strict JSON + Telugu hook generation.
- [x] Add free Wikipedia/Wikimedia city/town background fetcher (`scripts/fetch_city_bg.mjs`).
- [x] Redesign `templates/go_card.html` as a Telugu-only hook card with full-bleed city photo background.
- [x] Wire up image-only Telegram publishing (`@publicpunch90`).
- [x] Wire up Instagram publishing (`@publicpunch90`, `imgbb` + Graph API `v21.0` + status polling).
- [x] Configure all 6 GitHub Secrets and verify live GitHub Actions run.
- [x] Commit `data/seen_gos.json` back to the repo inside GitHub Actions so duplicate GOs are never reposted across cloud runs.
- [ ] Refresh `IG_ACCESS_TOKEN` before **February 21, 2027** (or set up a Meta System User non-expiring token).
- [ ] Automate weekly **MPLADS / eSAKSHI** MP Fund report cards across all AP constituencies.
- [ ] Optional: Auto-generate vertical `1080x1920` Reels/Shorts using free TTS (`edge-tts`) + `FFmpeg`.
