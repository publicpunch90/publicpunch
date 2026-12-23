# Public Punch — Automated Civic Transparency Engine

## Vision & Problem
Government data in India (daily Government Orders, budget releases, MP/MLA funds, and monthly state accounts) is publicly available but buried inside clunky portals and hard-to-read PDFs. **Public Punch** turns raw public government records into clean, neutral, bilingual (**English + Telugu**) social media cards—making it effortless for ordinary citizens in Andhra Pradesh (and later Telangana) to see where public money is sanctioned and spent.

## Core Principles
- **100% Automated & $0/month Stack:** Built on GitHub Actions, Playwright, Gemini API (free tier), HTML/CSS card rendering, Telegram Bot API, and Instagram Graph API—zero manual design or paid SaaS tools.
- **Strictly Neutral & Non-Partisan:** Zero political commentary or opinion. Equal factual coverage with exact official numbers, GO numbers / work IDs, dates, and source URLs on every card.
- **Accuracy Guardrails:**
  - *Sanction ≠ Cash Spent Today:* Clearly label orders as sanctioned/released rather than same-day cash outflow.
  - *Watch for Revalidations:* Distinguish fresh allocations from revalidations of older pending bills.
  - *Never Guess Digits:* Skip any GO where the exact rupee amount isn't clearly verified.

## Data Sources
### Phase 1 — Live Now (Andhra Pradesh Daily GOs)
- **AP GOIR (`goir.ap.gov.in`):** Daily `G.O.Rt.` (routine sanctions, protocol/event bills, BROs) and `G.O.Ms.` (major policy/scheme orders).
  - Key departments for VVIP/event spending: **General Administration (Protocol & Claims)**, **Finance (`FMU-GAD-I`)**, **Legislature Secretariat**, and **I&PR**.
  - *Known portal caveat:* AP GOIR occasionally changes HTML table markup, uses scanned PDFs, or adds CAPTCHAs.

### Phase 2 — Planned (Structured, High-Reliability Feeds)
- **MPLADS / eSAKSHI (`mplads.gov.in`):** Weekly MP Constituency Report Cards (₹5 Cr/year allocation, recommended vs. completed works, vendor payments). Structured data—zero OCR risk.
- **CAG Monthly Key Indicators (AP & Telangana):** Monthly state budget vs. actual spending summaries by sector and Major Head.
- **AP Finance Budget Volumes & Supplementary Estimates (`apfinance.gov.in`):** Annual/mid-year allocations under Major Heads `2011` (State Legislature), `2013` (Council of Ministers), `2070` (Protocol Directorate), and `2052` (Secretariat).
- **Telangana Expansion:** `goir.telangana.gov.in`, `ifmis.telangana.gov.in`, and CAG Telangana State Accounts.

## Technical Pipeline
1. **Fetch (`scripts/fetch_ap_goir.mjs`):** Daily GitHub Actions cron (8:00 PM IST / `30 14 * * *` UTC) scrapes candidate spending GOs, deduplicates via `data/seen_gos.json`, and sends PDFs inline to Gemini (`gemini-2.5-flash`) for OCR + strict JSON extraction + Telugu translation.
2. **Render (`scripts/render_card.mjs`):** Injects `data/latest_go.json` (fallback: `data/sample_data.json`) into `templates/go_card.html` (`1080x1350`, `Inter` + `Noto Sans Telugu`) and captures `output/card.png` via headless Playwright.
3. **Publish (`scripts/publish.mjs`):** Posts `output/card.png` with a bilingual caption to Telegram (via Bot API) and/or Instagram (via `imgbb` public URL + Instagram Graph API v21.0).

## Monetization Direction (Long-Term)
Treat as a **public-interest media + data brand**, not a consumer paywall:
- **Primary:** YouTube Shorts / Instagram reach → AdSense, neutral brand sponsorships (fintech, ed-tech, insurance), and audience memberships.
- **Higher Margin (B2B):** Clean, structured AP/TG GO and constituency datasets (CSV/API/custom reports) for regional newsrooms, researchers, and analysts.

## Immediate Backlog
- [ ] Add GitHub Secrets (`GEMINI_API_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, optional `IG_USER_ID`, `IG_ACCESS_TOKEN`, `IMGBB_API_KEY`).
- [ ] Run first live `workflow_dispatch` test and tune `goir.ap.gov.in` CSS selectors if needed.
- [ ] Commit `data/seen_gos.json` back to the repo inside GitHub Actions so duplicate GOs are never reposted.
- [ ] Add weekly **MPLADS / eSAKSHI** MP Fund report card template & fetcher.
- [ ] Optional: Auto-generate vertical `1080x1920` Reels/Shorts using free TTS (`edge-tts`) + `FFmpeg`.
