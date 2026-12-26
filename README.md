# Public Punch — 100% Cloud Automated Civic Transparency Engine

## Vision & Problem
Government spending records in India (daily Government Orders, budget proposals, MP/MLA funds, and state allocations) are scattered across clunky portals and dense PDFs. **Public Punch** turns verified public spending updates into clean, neutral, **Telugu-only hook-driven** social media **cards (`1080×1350`)** and **narrated Reels (`1080×1920`)** over real city/town photo backgrounds — running **100% in GitHub Actions at $0/month** with zero local PC or server maintenance.

## Live Channels (Reels-Only Publishing)
- **Telegram:** [`@publicpunch90`](https://t.me/publicpunch90) — Narrated Reel video (`sendVideo`, **no caption**). *(Image card posting is commented out in `scripts/publish.mjs`.)*
- **Instagram:** [`@publicpunch90`](https://www.instagram.com/publicpunch90/reels/) — **Reels (`share_to_feed=true`)** with Telugu caption (includes source & photo credit) via Meta Graph API `v21.0`. Meta app **Public Punch** is in **Live (Published) mode**.
- **YouTube Shorts:** Automated resumable upload via **YouTube Data API v3** (`categoryId: "25"`, Telugu metadata, `YOUTUBE_PRIVACY_STATUS=public`).
- **Repository:** `https://github.com/publicpunch90/publicpunch` (public repo; rolling GitHub Release `latest-reel` hosts the MP4 for Meta Reels).
- **Schedule (100% Automatic):**
  - **1:00 PM IST (`30 7 * * *` UTC):** Fact or True/False Reel (from verified Fact Bank)
  - **6:00 PM IST (`30 12 * * *` UTC):** Third Reel *(only when effective `REELS_PER_DAY === 3` and ≥ 60 unused facts)*
  - **8:00 PM IST (`30 14 * * *` UTC):** Daily district/representative series (finishes unposted `data/mla_queue.json` first)
  - **Thursday 7:00 PM IST (`30 13 * * 4` UTC):** **Long Video #1 (`16:9`)** — Full District Accountability Report (`long_district`, regular YouTube video + custom thumbnail)
  - **Sunday 11:00 AM IST (`30 5 * * 0` UTC):** **Long Video #2 (`16:9`)** — AP Public Money & Citizen Rights Deep Dive (`long_deep_dive`, regular YouTube video + custom thumbnail)
  - **Sunday 4:00 AM IST (`30 22 * * 6` UTC):** Weekly Fact Bank refresh + Instagram Insights report

---

## Core Principles
- **100% Cloud & $0/month Stack:** GitHub Actions, Google News RSS, Gemini API (free tier for text + native TTS), Wikipedia/Wikimedia Commons (free city/town photos), Playwright, FFmpeg, `imgbb`, GitHub Releases, Telegram Bot API, and Instagram Graph API.
- **Strictly Neutral & Non-Partisan:** Zero political commentary or bias. Official amounts, dates, locations, and source attribution on every card and Reel.
- **Telugu-First Public Hook:** Cards and Reels use **Telugu-only** copy (`Noto Sans Telugu`) led by a short, engaging factual hook (e.g., `ఇది మీకు తెలుసా?`).
- **Accuracy & Safety Guardrails:**
  - *Never Guess Digits:* Items without a clear verified rupee amount tied to AP public funds/projects are skipped.
  - *Never Publish Sample Data:* `render_card.mjs`, `render_reel.mjs`, and `publish.mjs` **never** fall back to `data/sample_data.json` (sample data requires an explicit `--sample` flag via `npm run demo` / `npm run reel:demo`).
  - *Fail Loudly on Fetch Errors:* `fetch` exits non-zero on missing `GEMINI_API_KEY`, empty feeds, or API errors so downstream steps never run with stale data.
  - *No Duplicate Reposts:* `data/seen_gos.json` is tracked in Git and auto-committed back by GitHub Actions after every successful publish (using `git pull --rebase` to prevent push conflicts).
  - **Internal-Audit-Only Sources (Strict):** Verified source labels, exact URLs, and covered claims are maintained internally in `data/audit_sources.json` via `scripts/lib/audit_log.mjs` for every post. Never render `#source`, `ఆధారం:`, source names, or URLs on any video frame, never speak them aloud, and omit source URLs from public YouTube/IG captions unless `INCLUDE_DESCRIPTION_SOURCES=true` is explicitly set.
- **No Criminal Cases Rule (Strict):** Never mention criminal cases, FIRs, or court cases for any MP or MLA anywhere in scripts, bullets, or templates. Focus strictly on taxpayer pay/perks, official work/fund utilization, and real constituency problems.
- **No On-Video or Spoken Source Lines:** `templates/go_reel.html`, `templates/go_card.html`, and `templates/long_video.html` contain **no** `#source` / `ఆధారం:` element, and spoken narration never reads URLs or source labels aloud. Photo credit appears subtly on Slide 4.
- **3-Fact Accountability Formula & Civic Entitlements (`data/civic_entitlements.json`):** Verified Dec 2026 official figures (`mp_india`, `mla_ap`, `local_bodies_ap`, `ap_budget_2026_27`, `citizen_rights_ap`). MP/MLA hooks lead with concrete taxpayer pay/MPLADS numbers (never name-only intros), followed by 2–3 verified facts and a local accountability + DM-share CTA.
- **YouTube YPP Visual Variety (4 Rotated Layouts):** Every card and Reel rotates `layout_variant` (`taxpayer_receipt`, `pay_contrast`, `budget_bars`, `citizen_action`) with distinct accent colors and card framing (zero AI avatars).
- **Audio Integrity (`render_reel.mjs`):** Video duration is calculated as `audioSeconds + 1.0` (`perSlide = (total + 3 * fadeDur) / 4`), `'-shortest'` is removed, and `ffprobe` verifies full audio is preserved.
- **Script Rules (`scripts/lib/reel_script.mjs`):** Pure Telugu script (zero Devanagari/Tamil/Kannada/Malayalam/Hangul), safe sentence splitting around initials (`టి. జి. భరత్`, `వై. బాలనాగి రెడ్డి`), 5 rotating openings per category, 2-second silence pause in True/False (hiding place name early), single-ask village reels (<15s), exact `"A, B, C లో మీది ఏది? కామెంట్ చేయండి."` for vote reels, and `"ఒక కోటి రూపాయలు"` speech normalization.
- **Strengthened Fail-Closed Validators (`scripts/lib/validator.mjs`):** `validatePureTeluguScript`, `validateNoNameOnlyHook`, `validateMinConcreteFacts`, `validateNoSpokenSource`, `validateTeluguMajority`, `validatePhotoReference`, `validateAmountWordsMatch`, `validateAllowedNumbersAndNames`, `validateNoOpinionsOrComparisons`, and `validateNotSampleData`.
- **Voice Lock (Do Not Modify):** Do **not** modify any voice/TTS settings, model names, prompts, or audio filters in `scripts/render_reel.mjs` unless explicitly requested.

---

## End-to-End Cloud Pipeline

```text
GitHub Actions (Daily 8:00 PM IST / workflow_dispatch)
        │
        ▼
1. scripts/fetch_ap_funds_feed.mjs
   • Fetches single combined Google News RSS query (AP spending/sanction/MPLADS)
   • Deduplicates via tracked data/seen_gos.json
   • Verifies rupee amount & generates Telugu hook JSON via Gemini
     (fallback chain: gemini-3.5-flash-lite → gemini-3.1-flash-lite → gemini-3.5-flash)
   • Downloads strictly relevant, copyright-safe photo via scripts/fetch_city_bg.mjs
     (Wikipedia search + Wikimedia Commons license check: CC0/PD/CC BY/CC BY-SA/GODL-India/Attribution;
     never falls back to "Andhra Pradesh" / Tirumala Temple)
   • Clears stale artifacts first; exits non-zero on error/empty feed
        │
        ▼
2. scripts/render_card.mjs
   • Renders templates/go_card.html (1080×1350) over city background → output/card.png
   • Exits 0 cleanly if data/latest_go.json is missing
        │
        ▼
3. scripts/render_reel.mjs
   • Renders 4 vertical slides of templates/go_reel.html (1080×1920)
   • Generates natural deep male Telugu voiceover via Gemini native TTS
     (gemini-3.8-flash-lite-tts → gemini-2.5-flash-preview-tts, voice: Charon)
     with clean edge-tts (te-IN-MohanNeural) fallback
   • Normalizes audio (loudnorm) & stitches slides + fade transitions (FFmpeg libx264)
     → output/reel.mp4
        │
        ▼
4. scripts/publish.mjs
   • Telegram: sendPhoto (output/card.png, no caption) + sendVideo (output/reel.mp4, no caption)
   • Instagram Card: uploads PNG to imgbb → Graph API v21.0 /media → polls FINISHED → /media_publish
   • Instagram Reel: uploads MP4 to rolling GitHub Release (latest-reel) →
     Graph API v21.0 REELS container (share_to_feed=true) → polls FINISHED → /media_publish
        │
        ▼
5. Commit & Push data/seen_gos.json (if: success()) + Upload Artifacts
   • git add data/seen_gos.json → commit → git pull --rebase origin main → git push
   • Uploads daily-civic-card (output/card.png) and daily-civic-reel (output/reel.mp4)
```

---

## Project Structure

| Path | Purpose |
| --- | --- |
| `scripts/select_series.mjs` | **Auto series selector (`npm run select`).** While `data/mla_queue.json` has unposted episodes, selects `mla`. After that, selects by IST weekday: Mon `mp`, Tue `money`, Wed `mla`, Thu `facts` (Fri–Sun exit cleanly). Logs a warning if a chosen queue is finished. |
| `scripts/fetch_ap_funds_feed.mjs` | Legacy standalone AP funds/GO RSS fetcher (merged into `money` / `public_money` inside `run_editorial_workflow.mjs`). |
| `scripts/fetch_ap_goir.mjs` | **Optional Indian-IP fetcher (`npm run fetch:goir`).** Scrapes `goir.ap.gov.in` directly (`#startupPopup`, `#BtnSearch`, `javascript:downloadFile`) when run from an Indian IP. |
| `scripts/discover_media.mjs` | **Real-World Media Discovery & Asset Collection Engine (`npm run media:discover`).** Discovers license-checked real photos & videos across priority tiers: MP/MLA portraits → infrastructure/projects → cities/towns/villages → government/parliament venues → optional Pexels/Pixabay licensed stock fallback. Writes `data/media_manifest.json`; strictly blocks AI-generated substitutes. |
| `scripts/fetch_rep_episode.mjs` | **MP & MLA District Series fetcher (`npm run fetch:mp` / `npm run fetch:mla`).** Loads `data/mp_queue.json` or `data/mla_queue.json`, fetches Google News RSS + Wikipedia summary + real-world media, outputs neutral pure-Telugu JSON, and advances cursor. |
| `scripts/fetch_city_bg.mjs` | Free ($0/month, no API key) strictly relevant, copyright-safe photo fetcher using Wikipedia + Wikimedia Commons license verification (`CC0`/`PD`/`CC BY`/`CC BY-SA`/`GODL-India`/`Attribution`, with attribution metadata and no generic `"Andhra Pradesh"`/Tirumala fallback). |
| `scripts/render_card.mjs` | Deletes stale `output/card.png`, renders `templates/go_card.html` at `1080×1350` from `data/latest_go.json` (or `sample_data.json` only with `--sample`). |
| `scripts/render_reel.mjs` | Deletes stale `output/reel.mp4`, renders 4 vertical `1080×1920` slides, generates natural male Telugu narration (Gemini TTS `Charon` → `edge-tts` fallback), stitches MP4 via FFmpeg. |
| `scripts/publish.mjs` | Publishes card + Reel to Telegram (no captions) and Instagram (`imgbb` for PNG, rolling GitHub Release `latest-reel` for MP4). Skips cleanly if `data/latest_go.json` is missing. |
| `scripts/run_daily.ps1` | Optional Windows local runner (loads `.env`, runs `fetch → render → reel → publish`, commits `data/seen_gos.json`). |
| `templates/go_card.html` | `1080×1350` dark frosted-glass Telugu-only hook card over full-bleed city background (`PUBLIC PUNCH` branding). |
| `templates/go_reel.html` | `1080×1920` 4-slide vertical Reel template (4 rotated YPP layouts, large Slide 4 ask, on-screen-only follow pill, photo credit only — no on-video source lines). |
| `templates/long_video.html` | `1920×1080` (`16:9`) chapter slide template for 2x/week long YouTube videos (4 rotated YPP palettes, horizontal comparison bars, progress bar, photo credit only). |
| `templates/long_thumbnail.html` | `1280×720` high-CTR Telugu YouTube thumbnail (full-width electric-yellow top headline with black outline, dramatic split left-vs-right contrast panels over real landmark photo, red/white bottom impact banner, town pill & `PUBLIC PUNCH` badge — zero politician faces or AI slop). |
| `templates/vertical_cover.html` | `1080×1920` **viral poster** vertical Reel/Short cover (bright vivid top landmark photo + 3-line stack: yellow text on ragged red brush stroke → massive white middle word → dark ink on warm golden parchment scroll banner — strictly inside the center `1080×1080` safe square for Instagram profile grid). |
| `scripts/lib/cover_meta.mjs` | Pure cover metadata, clean word-boundary `title_te` (`≤ 60` chars), auto-extraction of real verified numbers from fact Reels, and rule validator (`number_contrast`, `landmark_photo`, `abc_boxes`). |
| `scripts/render_covers.mjs` | Renders `output/cover.png` **before** `npm run reel` so every Short/Reel opens on the viral poster cover frame (`Slide 1 / 0:00`) + uploads via IG `cover_url` & tries YouTube Shorts thumbnail API (`--samples` renders 5 PNGs to `output/thumbnails/`). |
| `scripts/lib/bgm.mjs` | Auto-selects 1 of 3 royalty-free **CC BY 4.0** Incompetech MP3 tracks (`division.mp3`, `the_complex.mp3`, `unanswered_questions.mp3`) by content mood and outputs required attribution. |
| `assets/bgm/*.mp3` | 3 bundled royalty-free **CC BY 4.0** background tracks (`division.mp3`, `the_complex.mp3`, `unanswered_questions.mp3`) mixed softly under the locked `Charon` voiceover (`volume=0.18` Shorts/Reels, `volume=0.15` long videos) with smooth fade-out. |
| `scripts/lib/audit_log.mjs` | Internal-audit-only logger exporting `recordAuditEntry(...)` (upserts by `content_id`, sorted newest-first, no duplicates). |
| `data/audit_sources.json` | Internal source ledger (labels, exact URLs, covered claims — tracked in Git, never rendered on video or spoken aloud). Pre-populated with 14 verified sources for Long Video #1 (`mp_mla_sarpanch_pay_gap`). |
| `scripts/lib/reel_script.mjs` | Pure narration script builder: category-specific asks (`mla_vote`, `village_next`, fact rotating asks), 5 rotating openings per category, safe initial splitting, 2s True/False pause, pronoun replacement, `"ఒక కోటి రూపాయలు"`, 30-word limit, 4 `layout_variant`s, and source stripping. |
| `scripts/lib/validator.mjs` | Fail-closed validators: `validatePureTeluguScript`, `validateNoNameOnlyHook`, `validateMinConcreteFacts`, `validateNoSpokenSource`, `validateTeluguMajority`, `validatePhotoReference`, `validateAmountWordsMatch`, `validateAllowedNumbersAndNames`, `validateNoOpinionsOrComparisons`, `validateNotSampleData`. |
| `scripts/build_long_episode.mjs` | Builds structured chapter JSON (`data/long_episode.json`) for `long_district` and `long_deep_dive` from `district_series.json`, `civic_entitlements.json`, and strict-license photos. |
| `scripts/render_long_video.mjs` | Renders `1920×1080` chapter slides + `1280×720` `output/thumbnail.png`, generates **pure-Telugu chunked** per-chapter locked TTS voiceover (`~380`-char chunks, zero English instructions sent to TTS, `0.25s` breath pauses, `Achird` narrator, `Gacrux` Avva via `gemini-3.8-flash-tts` → `gemini-3.8-flash-lite-tts`; waits on rate limits; robotic `edge-tts` only if `ALLOW_ROBOT_VOICE=true`; `loudnorm`), mixes mood-matched BGM (`volume=0.15`), stitches `output/long_video.mp4`, and writes YouTube chapter timestamps (`data/long_chapters.json`). |
| `scripts/publish_youtube_long.mjs` | Resumable YouTube Data API v3 uploader for `16:9` regular videos (not `#Shorts`), auto-chapters + audit sources in description, custom thumbnail via `thumbnails.set`, and cursor advance after success only. |
| `data/civic_entitlements.json` | Verified December 2026 official AP/India figures (`mp_india`, `mla_ap`, `local_bodies_ap`, `ap_budget_2026_27`, `citizen_rights_ap`). |
| `data/long_video_cursor.json` | Tracks `districtIndex`, `deepDiveIndex`, and `postedIds` for 2x/week long YouTube videos (no duplicate uploads). |
| `data/fact_bank.json` | 116 verified pure-Telugu facts (led by 20 high-impact accountability facts from `civic_entitlements.json`, 0 non-Telugu Indic leaks, 0 unresolved pronouns). |
| `tests/long_video.test.mjs` | Tests `long_district` and `long_deep_dive` builders, pure Telugu narration, zero spoken sources, and zero on-video `#source`. |
| `data/seen_gos.json` | Deduplication list (tracked in Git; auto-committed by GitHub Actions). |
| `data/sample_data.json` | Sample payload used **only** with explicit `--sample` flag (`npm run demo` / `npm run reel:demo`). |
| `data/latest_go.json` | Active run payload (gitignored). |
| `data/bg_image.jpg` / `.png` | Active city/town background photo (gitignored). |
| `output/card.png` & `output/reel.mp4` | Rendered outputs (gitignored; uploaded as workflow artifacts). |
| `.github/workflows/publish.yml` | Single unified cloud workflow (`build` job with no publishing secrets → automatic `publish` job, concurrency `publicpunch-publish`). |

---

## npm Scripts

| Script | Command | Notes |
| --- | --- | --- |
| `npm run select` | `node scripts/select_series.mjs` | Resolves `auto|mp|mla|money|facts` series and checks queue completion. |
| `npm run fetch` | `node scripts/fetch_ap_funds_feed.mjs` | Standalone AP GO/Funds RSS fetcher (merged into `money` in `publish.yml`). |
| `npm run fetch:mp` | `node scripts/fetch_rep_episode.mjs --role mp` | MP District Series fetcher (`data/mp_queue.json` + `data/mp_cursor.json`). |
| `npm run fetch:mla` | `node scripts/fetch_rep_episode.mjs --role mla` | MLA District Series fetcher (`data/mla_queue.json` + `data/mla_cursor.json`). |
| `npm run media:discover` | `node scripts/discover_media.mjs` | Standalone real-world photo/video discovery CLI (no AI substitutes). |
| `npm run editorial:money` | `node scripts/run_editorial_workflow.mjs --series public_money` | Build-only `money` (`public_money` + merged AP GO feed) workflow (`--district`, `--dry-run`). |
| `npm run editorial:facts` | `node scripts/run_editorial_workflow.mjs --series people_should_know` | Build-only `facts` (`people_should_know`) utility workflow (`--district`, `--dry-run`). |
| `npm run render` | `node scripts/render_card.mjs` | Renders `output/card.png` from `data/latest_go.json` only (optional `#chart-block`). |
| `npm run reel` | `node scripts/render_reel.mjs` | Renders `output/reel.mp4` (or leaves 4 slide PNGs if full FFmpeg is absent locally). |
| `npm run publish` | `node scripts/publish.mjs` | Publishes card + Reel to Telegram & Instagram (skips if `latest_go.json` missing). |
| `npm run yt:auth` | `node scripts/get_youtube_token.mjs` | One-time local OAuth helper to generate `YOUTUBE_REFRESH_TOKEN`. |
| `npm run long:build` | `node scripts/build_long_episode.mjs` | Builds `data/long_episode.json` (`--mode format --format <name>`, `district`, or `deep_dive`). |
| `npm run long:render` | `node scripts/render_long_video.mjs` | Renders `1920×1080` chapter slides (with proof screens), `1280×720` thumbnail, and `output/long_video.mp4`. Uses `assets/voice/<content_id>.mp3` if present, else locked TTS unchanged. |
| `npm run long:publish` | `node scripts/publish_youtube_long.mjs` | Uploads `16:9` long video + custom thumbnail + chapter timestamps + sources (enabled by default). |
| `npm run long:shorts` | `node scripts/cut_shorts_from_long.mjs` | Cuts 2–3 distinct `9:16` Shorts per long video with unique hooks and parent video link. |
| `npm run queue:long` | `node scripts/run_script_queue.mjs --type long` | Runs the fully automatic queue for long videos (Tue & Sat 7 PM IST). |
| `npm run queue:short` | `node scripts/run_script_queue.mjs --type short` | Runs the fully automatic queue for daily Shorts (8 PM IST). |
| `npm test` | `node --test tests/*.test.mjs` | Runs all unit tests (validators, scripts, image pipeline, fact bank, long videos, automatic script queue). |
| `npm run demo` | `node scripts/render_card.mjs --sample` | Renders sample card locally (never publishes). |
| `npm run reel:demo` | `node scripts/render_reel.mjs --sample` | Renders sample Reel slides/MP4 locally (never publishes). |

---

## Fully Automatic Script Queue (`content/queue/*.json`)

**Zero approval, review, or manual holds block publishing.** All old fact, MP/MLA, 1 PM, 6 PM, Thursday/Sunday long, and weekly cron schedules are turned off. `.github/workflows/publish.yml` now runs **only**:
- **Long videos:** Tuesday & Saturday **7:00 PM IST** (`30 13 * * 2,6` UTC)
- **Daily Short:** Every day **8:00 PM IST** (`30 14 * * *` UTC)

### Queue Schema (`content/queue/*.json`)
See [`content/queue/example_rti_rights.json`](content/queue/example_rti_rights.json):
- `id`, `type` (`"long"` | `"short"`), `format` (`"explainer"` | `"step_by_step"` | `"myth_vs_fact"` | `"comparison"` | `"qa"`)
- `publish_date`, `expires_on`, `evergreen`
- `title`, `thumbnail_text`
- `scenes`: array of `{ title, on_screen_text, visual, narration, proof_screen? }` (**narration is never rewritten with AI**)
- `shorts`: array of Short hooks/points
- `claims`: array of `{ text, value, source_url, source_quote, backup_source_url?, backup_source_quote? }`

### Automatic Checks (Replace Manual Review)
1. **Claim Grounding:** Every number, date, and proper name in `title`, `thumbnail_text`, and `scenes` must match a claim.
2. **Live Source Verification:** Fetches each `source_url` (with retry) and verifies it supports the claim. If unreachable, requires a second working source.
3. **Separate AI Fact Check:** Compares the script strictly against fetched sources only (never memory, never rewriting narration).
4. **Policy & Similarity:** Blocks expired scripts, party opinions, accusations about named people, and scripts `> 30%` similar to the last 20 (`data/long_script_history.json`).
5. **Post-Render QA:** Checks that audio is complete, text fits inside bounds (`fit_report.json`), visuals aren't blank, and video length matches audio length.
6. **Automatic Evergreen Fallback:** If any check fails, that video is skipped, logged in `data/queue_state.json`, Telegram is alerted, and the next valid evergreen script is published instead.

### Search tags (`config/search_tags.json`)
Every script needs an entry under its `id`. YouTube says title, thumbnail and description matter more than tags, so each entry also has one searchable sentence.
- `about_en`: one or two natural sentences (40–200 characters) on what the video covers. It opens the YouTube description and sits above the Instagram hashtags.
- `tags`: at least 8 real search phrases: English, Telugu script, and Telugu typed in English letters (`kukka katu`). Together at most 500 characters on YouTube.
- `hashtags`: exactly 3 on the topic, most important first. The state, `#Telugu`, `#PublicPunch` and `#Shorts` are added automatically. Instagram gets 5 in total.
- `regions`: `ap`, `ts` or both, whichever the video is about.
- **Only words the video is really about.** No "viral"/"trending" words and no current party names. Any number must be in the script or its claims.

Check all waiting scripts: `npm run tags:check`. To also print one video's tags for pasting into YouTube Studio: `npm run tags:check -- avva_02_cyber`.
When posting, a bad or missing entry never blocks the video: unusable tags are left out. Captions over a platform's limit (Instagram 2,200, YouTube 5,000 characters) lose their last source lines first.

### Optional MY VIEW (Never Blocks)
1. Uses `assets/voice/<id>.mp3` if present (syncing slides proportionally).
2. Otherwise uses a matching line from `data/my_views.json` **word for word**.
3. If neither exists, leaves the scene out completely. Never invents opinions. Existing TTS voice settings remain unchanged.

### Operations
- **Per-platform state (`data/queue_state.json`):** Saved immediately after each platform succeeds so nothing is posted twice.
- **Kill switch:** `PAUSE_POSTING=true` pauses all runs immediately.
- **Low-stock alert:** Sends a Telegram alert when **< 7 days** of valid content remain (if queue is empty, posts nothing).
- **Description sources:** `INCLUDE_DESCRIPTION_SOURCES` defaults to **`true`**.

---

## Single Unified Workflow (`.github/workflows/publish.yml`)

All workflows are consolidated into **one fully automatic** workflow: **`.github/workflows/publish.yml`** (no manual approval steps, one concurrency group `publicpunch-publish`).
- **Schedule:** Daily at **8:00 PM IST** (`30 14 * * *` UTC).
- **Manual `workflow_dispatch` inputs:** `series` (`auto|fact_check|mla_vote|town_receipt|village_next`, default `auto`), `dry_run` (default `false`).
- **Pipeline steps:** **`collect` → `validate` (fail closed) → `render` (card + reel) → `publish` → `save state`**.
- **Per-platform state saving:** `data/publish_state.json` is written **immediately after each platform succeeds** (`telegram_card`, `instagram_card`, `telegram_reel`, `instagram_reel`) and committed with `if: always()`, so retries never repost.
- **Multi-Slot Automated Schedule (`REELS_PER_DAY`, default `2`, range `1–3`):**
  - **1:00 PM IST (`30 7 * * *`):** `fact` or `true_false` (from verified Fact Bank, weighted by Instagram Insights winner).
  - **6:00 PM IST (`30 12 * * *`):** Third Reel (`fact` or `true_false`), **only when effective `REELS_PER_DAY === 3`**.
  - **8:00 PM IST (`30 14 * * *`):** Daily series (finishes unposted `data/mla_queue.json` first):
    - **Mon (`surprising_fact`):** మీకు తెలుసా? (surprising town fact)
    - **Tue (`district_record`):** District record (biggest, oldest, first, only — requires **2 independent sources**)
    - **Wed (`mla_vote`):** ₹1 కోటి vote (A/B/C: roads, water, schools + MLA name)
    - **Thu (`meet_mp`):** Meet your MP, with one verified fact (labeled **`Wikipedia`**)
    - **Fri (`town_receipt`):** Town receipt (verified AP GOIR/eSAKSHI works only — falls back to a verified Fact Bank fact if none)
    - **Sat (`meet_mla`):** Meet your MLA, with one verified fact (labeled **`Wikipedia`**)
    - **Sun (`village_next`):** Your village, next (from Instagram comments; otherwise asks viewers to comment their village)
  - **Weekly Sunday 4:00 AM IST (`30 22 * * 6`):** Refreshes `data/fact_bank.json` (`scripts/collect_facts.mjs`, keeping ≥ 60 unused facts) and runs Instagram Insights (`scripts/fetch_ig_insights.mjs`) with Telegram summary + 14-day auto-scale check.
- **Pending state & per-slot publish state:** Cursors (`mla_cursor.json`, `district_cursor.json`), `slot_state.json`, and `fact_bank.json` `used` flags are written to `data/pending_state.json` during `collect` and **applied ONLY after a successful publish** in `scripts/publish.mjs`. Each slot uses its own `content_id` (`YYYY-MM-DD:<slot>`).
- **Fact Bank (`data/fact_bank.json`):** 96+ clean, pure-Telugu, surprise-scored facts (never saves English as `fact_te`!). Batch-translated via Gemini with retry/fallback, filtered to drop dull Wikipedia definitions/headquarters/population/coordinates and any district-conflicting mentions, sorted by `surprise_score` so best facts post first, and verified via Wikidata for `biggest`/`first`/`only`/`oldest` record claims. `TRUE`/`FALSE` variants are fully in Telugu and only create a `FALSE` claim when the swapped Telugu district name literally appears in the sentence. Alerts Telegram if unused count < 60.
- **Telugu-only validation:** `validator.mjs` fails closed if `headline_te` or `summary_te` is mainly English (allows short proper names, numbers, and abbreviations).
- **Instagram Reel resilience:** `publish.mjs` retries `publishReelToInstagram` twice (10s backoff) and sends a detailed Telegram alert on failure (note: `data/publish_state.json` confirmed the previous run posted `telegram_card`, `instagram_card`, and `telegram_reel`, while `instagram_reel` failed).
- **Fixes & Neutrality:** Fixed **Anakapalli MP** (`C. M. Ramesh`, BJP, `AP-5`), labeled Wikipedia honestly as **`Wikipedia`**, removed approve/disapprove CTAs (replaced with neutral specific comment questions + follow line), and added `scripts/lib/rep_crosscheck.mjs`.
- **Voice Lock:** `scripts/render_reel.mjs` voice, TTS, and audio settings remain untouched.
- **No-data rule:** If a slot (`fact_check` or `town_receipt`) has no verified record, it is **skipped** with a Telegram alert (`TELEGRAM_OPS_CHAT_ID`) — no filler is posted.
- **Image pipeline (`scripts/lib/image_pipeline.mjs`):**
  - Order: **(a) Wikimedia Commons file search → (b) Wikipedia page image → (c) Openverse API**.
  - Accepts **only** `CC0`, `Public Domain`, `CC BY`, or `CC BY-SA`.
  - Title/tags must match the town/landmark; rejects logos, maps, portraits, and AI images.
  - Verifies the file downloads, decodes (`jpeg`/`png`), and is **at least `1000px` wide**.
  - Displays author and license on the card and reel (`#bg_credit`).
  - If nothing passes, uses a designed **illustrated CSS template** (`.illustrated-bg`, never blank, never referring to a photo).
- **Pre-publish checks:**
  - `render_card.mjs` verifies all visible text elements fit inside the `1080×1350` card bounds.
  - `validate_payload.mjs` fails closed if copy mentions a photo without a verified real photo behind it (`has_bg_photo: true`).
  - Verifies amount digits match amount in words from source PDFs.
  - Rejects unverified numbers/names not present in the stored record (ignoring `@publicpunch90`).
  - Rejects opinions, accusations, and party comparisons (English & Telugu).
  - Requires `verified: true`, valid `source_url`, and date on every work record.
  - Strictly blocks sample data (`data/sample_data.json`).
  - Run tests with **`npm test`** (`tests/*.test.mjs`).
- **Operations & Kill Switch:**
  - `TELEGRAM_OPS_CHAT_ID` (optional secret): receives failures, skipped posts, and token-expiry warnings in a private Telegram chat.
  - `IG_TOKEN_EXPIRES_AT` (optional repo variable, e.g. `2027-02-21`): warns **10 days** before the Instagram token expires (falls back to Meta `debug_token`).
  - `PAUSE_POSTING=true` (repo variable): immediately pauses all publishing.
- **Voice Lock:** `scripts/render_reel.mjs` voice, TTS, and audio settings remain untouched.

### Shared Layer B Components
- **`scripts/lib/editorial_engine.mjs`**: Common story schema, mandatory source verification gate, status lifecycle (`DISCOVERED → VERIFIED → SELECTED → GENERATED → APPROVED → PUBLISHED` / `REJECTED`), deduplication against `data/story_queue.json`, weighted editorial scoring (`25/20/20/15/10/10`), license-checked Wikimedia Commons media helper, `storyToCardPayload(story)` adapter, and per-run report writer (`data/reports/<workflow>_latest.json`).
- **Optional Chart Support (`#chart-block`)**: Both `templates/go_card.html` and `templates/go_reel.html` include a hidden-by-default horizontal bar chart container rendered only when `chart_bars` is populated (e.g., `Public Money` comparisons).
- **Known Limitations**:
  - `goir.ap.gov.in` geo-blocks GitHub runner IPs (cloud uses Google News RSS; `fetch:goir` runs from Indian IPs).
  - Live work-by-work MLA CDF data is not uniformly published online; profiles transparently note this instead of guessing figures.
  - Some regional representatives lack openly licensed Wikimedia Commons portraits; the engine automatically falls back to license-verified constituency/city landmarks (zero AI substitutes).
  - Free-tier Gemini TTS occasionally loops long audio; `render_reel.mjs` detects excess WAV duration, retries, and falls back to `edge-tts` (`te-IN-MohanNeural`).
  - Layer B editorial workflows run in `dryRun: true` / `enabled: false` until manually enabled in `config/workflows.json` and their workflow schedules are uncommented.

---

## Technical Decisions & Gotchas Solved

1. **Why Google News RSS instead of `goir.ap.gov.in` in the cloud?**
   AP GOIR drops/times out connections from GitHub Actions' US/EU Azure datacenter IPs (even with 60s timeout + retries + `ignoreHTTPSErrors: true`). Google News RSS responds in ~1s globally and never geo-blocks. `fetch_ap_goir.mjs` is kept as `npm run fetch:goir`.
2. **Google News RSS HTTP 429 rate limits:**
   Rapid back-to-back RSS queries trigger `HTTP 429` on shared GitHub runner IPs. Fixed by using **1 combined query** and tolerating per-query errors unless zero items are returned.
3. **Gemini API model availability & 503 spikes:**
   - `gemini-2.5-flash` returns `404` for new API keys.
   - `fetch_ap_funds_feed.mjs` uses a fallback chain (`gemini-3.5-flash-lite` → `gemini-3.1-flash-lite` → `gemini-3.5-flash`) with 2 attempts each on transient `429`/`500`/`503` errors.
   - Free-tier image generation (`gemini-3.1-flash-lite-image`) returns `HTTP 429 limit: 0`, so city/town backgrounds use **Wikipedia's free `pageimages` API** (`scripts/fetch_city_bg.mjs`).
4. **Natural Telugu Male Voiceover (Gemini Native TTS):**
   - `edge-tts` with artificial pitch shift (`-10Hz`) and bass EQ sounded robotic.
   - Switched to **Gemini native TTS** (`gemini-3.8-flash-lite-tts` with fallback `gemini-2.5-flash-preview-tts`, voice **`Charon`** — works HTTP 200 on the free tier).
   - Includes a pronunciation cue so **`"మీకు"`** is spoken strictly with the long `"ee"` sound (**`"MEE-ku"`**, not `"maa-ku"`).
   - Uses clean broadcast loudness normalization (`loudnorm=I=-16:TP=-1.5:LRA=11`, `192k` AAC) with un-distorted `edge-tts` (`te-IN-MohanNeural`) as fallback.
5. **Instagram Reels Video Hosting:**
   - `imgbb` only hosts images, and `catbox.moe` blocks GitHub Actions IPs (`HTTP 412: Invalid uploader`).
   - Solved with **zero third-party hosts and zero extra secrets**: `publish.mjs` uses the built-in `GITHUB_TOKEN` to overwrite a single rolling GitHub Release asset (`latest-reel`) on this public repo and passes its direct HTTPS URL to Meta Graph API `v21.0`. Previous `reel-*.mp4` assets are deleted each run so storage never bloats.
6. **Meta / Instagram Graph API Requirements:**
   - Requires a Professional (Creator/Business) Instagram account linked to a Facebook Page (`Public Punch`).
   - On Facebook's New Pages Experience / Business Portfolio, `me/accounts` returns `[]` unless **`business_management`** is granted alongside `instagram_basic`, `instagram_content_publish`, `pages_show_list`, and `pages_read_engagement`.
   - `IG_USER_ID` must be the **numeric** ID (`1784...`), not the username.
   - `publish.mjs` polls `/{creation_id}?fields=status_code` until `FINISHED` for both images and Reels.
   - **Token expiry:** Long-lived User Access Tokens last **60 days** (current token expires **February 21, 2027**). Refresh it in Meta's Access Token Debugger and update `IG_ACCESS_TOKEN` in GitHub Secrets before expiry.
7. **GitHub Actions Push Race Condition:**
   - Added `concurrency: { group: daily-civic-card, cancel-in-progress: false }` and `git pull --rebase origin main` before `git push` when committing `data/seen_gos.json`.

8. **Long Video TTS English-Instruction Leak Fix (`render_long_video.mjs`):**
   - On long 700–1,200 char chapters, Gemini TTS sometimes literally reads English meta-instructions aloud inside `contents[0].parts[0].text`.
   - Fixed by sending **ONLY pure Telugu text** (zero English instructions) split into **`~380`-char sentence chunks** with `0.25s` natural breath pauses stitched cleanly into one WAV using the locked `Charon` voice.
9. **Same-Day Re-Run `content_id` Collision Fix (`collect_district.mjs`):**
   - Fact/record/true-false posts now include `fact.id` in `content_id` (`YYYY-MM-DD:<slot>:<fact_id>`) so re-running `1pm` or `8pm` on the same day with a new fact never skips Instagram or YouTube.
10. **YouTube Custom Thumbnails & Shorts Opening Cover Frame:**
    - Long video `thumbnails.set` returns `HTTP 403` until the YouTube channel completes **one-time phone verification** (*Studio → Settings → Channel → Feature eligibility → Intermediate features*).
    - For Shorts/Reels, `render_covers.mjs` runs **before** `npm run reel` and `output/cover.png` is applied directly as **Slide 1 (`0:00`)** inside `output/reel.mp4` (and passed to Instagram via `cover_url`).
11. **Clean Captions & CI Auto-Stash (`publish.mjs`, `publish.yml`):**
    - Deduped identical `headline_te`/`summary_te` lines and stripped double `ఫోటో:` prefixes in captions/descriptions; required **CC BY 4.0** music attribution is appended automatically.
    - Generated `data/long_episode.json` & `data/long_chapters.json` are gitignored/untracked, and `Save state` uses `git pull --rebase --autostash origin main`.
12. **Meta App `5258005` (`API access blocked`) Fix:**
    - Switching the **Public Punch** Meta Developer App from `Unpublished` (Development) to **`Published` (Live mode)** with Privacy Policy URL cleared the `OAuthException` `5258005` block across both comments and Reels publishing.

---

## GitHub Secrets Configuration
Add these 6 secrets in **Repository → Settings → Secrets and variables → Actions**:

| Secret Name | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Gemini text/JSON summarization + Gemini native TTS voiceover. |
| `TELEGRAM_BOT_TOKEN` | Bot token from `@BotFather` (bot must be **Admin** with **Post Messages** ON). |
| `TELEGRAM_CHAT_ID` | `@publicpunch90` (or numeric `-100...` for private channels). |
| `IMGBB_API_KEY` | Free API key from [api.imgbb.com](https://api.imgbb.com/) for PNG card hosting. |
| `IG_USER_ID` | Numeric Instagram Business/Creator Account ID (`1784...`). |
| `IG_ACCESS_TOKEN` | Long-lived (60-day) Meta User Access Token with the 5 permissions above. |

*(Built-in `GITHUB_TOKEN` is passed automatically by GitHub Actions — no manual secret needed.)*

### YouTube Shorts Setup
1. In **Google Cloud Console**, enable **YouTube Data API v3**.
2. Configure the **OAuth Consent Screen** and set Publishing Status to **In Production** (so the refresh token does not expire every 7 days).
3. Create an **OAuth 2.0 Client ID** (*Web application*) with Authorized Redirect URI:
   `http://localhost:3456/callback`
4. Set `YOUTUBE_CLIENT_ID` and `YOUTUBE_CLIENT_SECRET` in your local `.env` (or PowerShell env) and run once:
   ```powershell
   npm run yt:auth
   ```
   Approve access in the browser and copy the printed `YOUTUBE_REFRESH_TOKEN`.
5. Add these GitHub Actions Secrets:
   - `YOUTUBE_CLIENT_ID`
   - `YOUTUBE_CLIENT_SECRET`
   - `YOUTUBE_REFRESH_TOKEN`
6. Optional repo variable: `YOUTUBE_PRIVACY_STATUS` (defaults to `private` so uploads work immediately before Google's API audit; switch to `public` once approved).

Optional environment overrides (no code changes needed):
- `GEMINI_TTS_VOICE` — default `Charon` (other deep male options: `Orus`, `Fenrir`).
- `REEL_VOICE` — fallback `edge-tts` voice (default `te-IN-MohanNeural`).
- `PEXELS_API_KEY` / `PIXABAY_API_KEY` — optional Tier-5 licensed stock photo/video fallback (only used when authentic Wikimedia Commons media is unavailable). **No AI-generated image substitutes** are used.

> **Security:** Never commit API keys, `.env`, `data/latest_go.json`, `data/bg_image.*`, or `output/` to Git. `data/seen_gos.json` is intentionally tracked.

---

## Local Testing (PowerShell)

Use `;` (not `&&`) in Windows PowerShell 5.1:

```powershell
# Install dependencies & Playwright Chromium
npm install; npx playwright install chromium

# Render sample card explicitly (--sample flag; never publishes)
npm run demo

# Render sample Reel slides (install Gyan.FFmpeg via winget to encode MP4 locally)
npm run reel:demo

# Test live cloud fetcher + render card
$env:GEMINI_API_KEY="YOUR_KEY"; npm run fetch; npm run render

# Test city/town background photo lookup
node scripts/fetch_city_bg.mjs "Kurnool"
```

---

## Week 1 Roadmap — Kurnool District Series (కర్నూలు జిల్లా సిరీస్)

### Strategy & Feed Rules
- **AP District Series Only (No GO Mixing):** Pause the daily GO/news cron (`fetch_ap_funds_feed.mjs` / `fetch_ap_goir.mjs` kept for manual runs only) so the Instagram, Telegram, and YouTube Shorts feeds stay 100% cohesive.
- **1 District = 1 Week:** Cover Kurnool's **1 Lok Sabha MP + 7 Assembly MLAs (8 episodes total)** in 7 days (2 posts on Day 1: MP in the morning, Kurnool HQ MLA in the evening; then 1 MLA per day for Days 2–7).
- **Strictly Neutral & Objective:** No comparisons, no synthetic ratings/scores, and equal factual treatment across all parties (TDP, YSRCP, BJP).
- **Safe Visuals:** Use license-checked Wikimedia Commons portraits (CC BY-SA / GODL-India with credit) and fall back automatically to the constituency/city landmark photo (`fetch_city_bg.mjs`) if no openly licensed portrait is available.

### Week 1 Episode Schedule (Kurnool District)

| Day | Episode | Slot (IST) | Constituency | Representative | Party | Primary Public Data Sources |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Day 1 (Mon)** | Ep 1/8 | 8:30 AM | Kurnool (Lok Sabha MP) | Bastipati Nagaraju Panchalingala | TDP | eSAKSHI (`mplads.gov.in`), Sansad (`sansad.in`), PRS, ECI/MyNeta |
| **Day 1 (Mon)** | Ep 2/8 | 8:00 PM | Kurnool (137) | T. G. Bharath | TDP | ECI/MyNeta Affidavit, AP Legislature, verified constituency news/GOs |
| **Day 2 (Tue)** | Ep 3/8 | 8:00 PM | Pattikonda (142) | K. E. Shyam Kumar | TDP | ECI/MyNeta Affidavit, AP Legislature, verified constituency news/GOs |
| **Day 3 (Wed)** | Ep 4/8 | 8:00 PM | Kodumur – SC (143) | Boggula Dastagiri | TDP | ECI/MyNeta Affidavit, AP Legislature, verified constituency news/GOs |
| **Day 4 (Thu)** | Ep 5/8 | 8:00 PM | Yemmiganur (144) | B. V. Jaya Nageswara Reddy | TDP | ECI/MyNeta Affidavit, AP Legislature, verified constituency news/GOs |
| **Day 5 (Fri)** | Ep 6/8 | 8:00 PM | Mantralayam (145) | Y. Balanagi Reddy | YSRCP | ECI/MyNeta Affidavit, AP Legislature, verified constituency news/GOs |
| **Day 6 (Sat)** | Ep 7/8 | 8:00 PM | Adoni (146) | Dr. P. V. Parthasarathi | BJP | ECI/MyNeta Affidavit, AP Legislature, verified constituency news/GOs |
| **Day 7 (Sun)** | Ep 8/8 | 8:00 PM | Alur (147) | Busine Virupakshi | YSRCP | ECI/MyNeta Affidavit, AP Legislature, verified constituency news/GOs |

### 4-Slide Telugu Reel & Card Structure
- **Top Badge:** `కర్నూలు జిల్లా సిరీస్ • Ep X/8`
- **Slide 1 (Intro & Identity):** *"కర్నూలు జిల్లా సిరీస్‌లో భాగంగా, ఈరోజు మనం [నియోజకవర్గం] [ఎంపీ/ఎమ్మెల్యే] గురించి తెలుసుకుందాం."* + Name, Party, Constituency, Terms Elected.
- **Slide 2 (Official Background):** Previous terms/roles + ECI affidavit summary (education, declared assets & liabilities — attributed to ECI).
- **Slide 3 (Funds & Track Record):**
  - *MP Episode:* Official **eSAKSHI / MPLADS** funds allocated, sanctioned, works completed + **Sansad / PRS** attendance & questions.
  - *MLA Episodes:* Verified constituency allocations/updates (transparently noting if live work-by-work MLA CDF data is not published online — never guessing figures).
- **Slide 4 (Neutral Engagement CTA):**
  *"మీ నియోజకవర్గంలో పనులు ఎలా జరుగుతున్నాయి? ఆయన పనితీరుకు మద్దతు ఇస్తే లైక్ చేయండి — ఏదైనా సూచన లేదా సమస్య ఉంటే కామెంట్ చేయండి 👇"*

### Week 1 Technical Implementation Checklist
- [ ] Add `data/kurnool_queue.json` (8 entries above) and `data/series_cursor.json` (starts at `0`, auto-committed by GitHub Actions after each run).
- [ ] Add license-checked Wikimedia portrait lookup with fallback to `fetch_city_bg.mjs`.
- [ ] Update `templates/go_card.html` and `templates/go_reel.html` for the District Series badge and 4-slide profile layout.
- [ ] Switch `.github/workflows/generate_cards.yml` cron to run the District Series queue (keep daily GO fetchers as manual `workflow_dispatch` only).
- [ ] (Optional) Add YouTube Data API v3 upload step to post `output/reel.mp4` as a YouTube Short alongside Instagram Reels & Telegram.

---

## 2x/Week Long YouTube Videos (`16:9`, 5–8 min)
Running alongside daily Shorts/Reels/Telegram inside the same single workflow (`.github/workflows/publish.yml`) using **zero extra secrets** and the **same locked TTS voice (`Charon` → `edge-tts` `te-IN-MohanNeural` + `loudnorm`)**:

1. **Thursday 7:00 PM IST (`long_district`):** *Full District Accountability Report* — rotates district by district through `data/district_series.json`.
   - Chapters: Hook (MP ₹2.86L vs Sarpanch ₹3,000 + ₹1.32L debt/citizen) → District MP (pay, DA, MPLADS ₹5 Cr/yr, 71.8% AP unspent) → District MLAs (2 per slide, neutral, BNS Sec. 356 safe) → AP Budget ₹100 breakdown & 16th FC ₹28,785 Cr local grants → Citizen Rights (RTI ₹0/₹10 + ₹25k penalty, Gram Sabha Sec. 6) → Closing CTA.
2. **Sunday 11:00 AM IST (`long_deep_dive`):** *Evergreen AP Public Money & Citizen Rights Deep Dives* — high-searchability Telugu explainers (*MP vs MLA vs Sarpanch 95x pay gap*, *AP Budget 2026–27 ₹100 breakdown*, etc.).
3. **Per-Chapter Locked Audio:** Each chapter is synthesized separately (20–60s so Gemini TTS never loops), stitched with FFmpeg, and timed into `data/long_chapters.json` for automatic YouTube chapter timestamps (`00:00`, `00:34`, ...).
4. **Custom Thumbnail & Metadata:** Renders a bold `1280×720` PNG thumbnail (`templates/long_thumbnail.html`), uploads via `thumbnails.set`, puts chapter timestamps + public sources in the YouTube description, and keeps **no on-video or spoken source lines**.
5. **Idempotent Cursor:** `data/long_video_cursor.json` (`districtIndex`, `deepDiveIndex`, `postedIds`) advances **only** after a successful YouTube upload.

---

## Completed Milestones & Backlog
- [x] Isolated local Git config (`publicpunch90`) separate from global Git account.
- [x] Production bug fixes (no sample fallback, fail loud on fetch errors, track `data/seen_gos.json`).
- [x] 100% cloud Google News RSS + Gemini fallback chain (`fetch_ap_funds_feed.mjs`).
- [x] Free Wikipedia/Wikimedia/Openverse strict-license background photo pipeline (`scripts/lib/image_pipeline.mjs`) + designed illustrated CSS fallback.
- [x] Telugu-only hook card (`1080×1350` with auto-fit) and 4-slide vertical Reel (`1080×1920`).
- [x] Natural deep male Telugu voiceover via Gemini native TTS (`Charon` + `"MEE-ku"` cue + `loudnorm`) with `ffprobe` full-audio check.
- [x] Automated **Reels-only** publishing to Telegram (`sendVideo`), Instagram Reels (Meta app in **Live/Published** mode, rolling GitHub Release `latest-reel`), and **YouTube Shorts** (`YOUTUBE_PRIVACY_STATUS=public`).
- [x] Single unified automatic workflow (`.github/workflows/publish.yml`) with per-platform idempotent `data/publish_state.json`.
- [x] Verified December 2026 `data/civic_entitlements.json`, **3-Fact Accountability Formula**, **4 rotated YPP layout variants**, and **116 pure-Telugu facts** in `data/fact_bank.json` (led by 20 high-impact accountability facts).
- [x] Removed on-video and spoken source lines (stored internally in JSON & added to IG/YT captions).
- [x] **50/50** unit tests passing (`npm test`) and **116/116** facts passing fail-closed validation.
- [x] **2x/week `16:9` long YouTube videos** (`long_district` Thu 7 PM IST, `long_deep_dive` Sun 11 AM IST) with upgraded 6-chapter `mp_mla_sarpanch_pay_gap` script, per-chapter locked TTS, auto-chapters, and custom `1280×720` thumbnails.
- [x] **Vertical covers (`1080×1920`, center `1080×1080` safe square)** wired via IG `cover_url` & YouTube Shorts thumbnail API.
- [x] **3 royalty-free CC BY 4.0 BGM tracks** (`assets/bgm/`) auto-selected by content mood with automatic description attribution.
- [x] **Internal-audit-only source ledger** (`data/audit_sources.json` + `scripts/lib/audit_log.mjs`) and strict **No Criminal Cases** rule enforced & tested.
- [x] **Meta app switched to Live mode** (cleared `5258005`), **YouTube channel phone-verified** (custom `1280×720` thumbnails enabled via API), **Long Video #1** live with pure-Telugu chunked TTS & high-CTR split-contrast thumbnail.
- [x] **Viral poster `1080×1920` Short/Reel cover** (vivid top landmark photo + red brush + parchment scroll, safe center square, opening `0:00` frame + IG `cover_url`).
- [x] **Same-day unique `content_id`**, deduped captions, stripped double `ఫోటో:` prefix, and `--autostash` CI state save.
- [x] **BGM tuned** to `18%` on Shorts/Reels and `15%` on long videos with automatic CC BY 4.0 credits.
- [x] **Animated Scenes Default (`templates/animated/`)**: 22 pure-`draw(t)` scenes (no CSS animations, no unseeded `Math.random()`), separate `1920×1080` and `1080×1920` safe-zone layouts, sentence-by-sentence `ffprobe`-measured timing, unified adjustable character (`farmer`, `officer`, `shopkeeper`, `student`, `homemaker`), per-scene legacy slide fallback + Telegram alert, and **80/80 tests passing**.
- [x] **Signature "అవ్వ లెక్క" Shorts Format (`config/avva_config.json`, `scripts/lib/avva_lekka.mjs`)**: 3 series (`avva_lekka`, `avva_jagratta`, `avva_adigindi`), 6 animated settings, 5 dignified Avva expressions, code-only conversion math (`₹4,000` unit in config with SERP source URL), dual-voice routing with narrator+speech-bubble fallback, and non-partisan neutrality enforcement.
- [ ] Refresh `IG_ACCESS_TOKEN` before **February 21, 2027** (or configure a non-expiring Meta System User token).
- [ ] Add automated weekly **MPLADS / eSAKSHI** constituency report cards across all AP MPs.

---

## Animated Scene Engine & Signature "అవ్వ లెక్క" Format

Animated Canvas2D scenes are now the **default** for **all videos** (long `1920×1080` and Shorts/Reels `1080×1920` with separate vertical layouts that keep key text clear of the bottom `400px` and right `170px` platform UI edges).

### Modular Structure (`templates/animated/`)
- `fonts/` — Bundled Telugu display fonts (`Ramabhadra` + `Noto Sans Telugu` 800 woff2).
- `parts/core.js` — Easing, seeded PRNG (`R`), palette, Indian number formatting, Telugu wrapping/auto-fit (`txFit`, `txWrap`), safe-zone transform-aware overflow tracking.
- `parts/characters.js` — Original `granny` (with 7 dignified expressions: `shocked`, `doubtful`, `laughing`, `angry`, `proud`, `worried`, `sad`), `person`, and ONE unified adjustable `drawCharacter` powering `farmer`, `officer`, `shopkeeper`, `student`, and `homemaker`.
- `parts/props.js` — Original coins, truck, speech bubble, gavel, scales of justice, document page, magnifying glass, stamp, smartphone, shield, zigzag receipt bill, stylized regional map, checklist row, question burst.
- `parts/charts.js` — Data-driven animated bar rows, proportional split card, donut breakdown, and people grid.
- `parts/backgrounds.js` & `parts/settings.js` — Pure `draw(t)` animated backgrounds + 12 Avva settings (`tea_stall`, `bus_stop`, `bank`, `ration_shop`, `farm`, `secretariat`, `home`, `doorstep`, `village_street`, `school`, `roadside`, `office_queue`; unknown setting throws an explicit error).
- `parts/transitions.js` — `circle_iris`, `wipe_left`, `wipe_up`, `split_curtain`, `diamond`.
- `parts/scenes_core.js` (11), `parts/scenes_general.js` (8), `parts/scenes_avva.js` (3) — **22 total pure-`draw(t)` scenes**, completely topic-neutral with zero hardcoded pension figures.
- `scene.html` & `render.js` — Modular browser canvas runner and ESM CLI renderer.

### All 22 Scenes
- **Original 4 (data-driven):** `coin_counter`, `bar_race`, `split_card`, `people_grid`
- **Civic / Topic 7:** `court_case`, `checklist`, `document_check`, `phone_scam`, `bill_breakdown`, `map_location`, `question_ending`
- **General 8:** `big_number`, `before_after`, `timeline`, `step_by_step`, `myth_vs_fact`, `question_answer`, `quote_card`, `character_talking`
- **Signature Avva 3:** `avva_reaction`, `avva_slate`, `avva_punchline`

### Timing, Auto-Selection & Fallback
- **Sentence-by-Sentence Audio Timing (`scripts/lib/sentence_timing.mjs`):** Voice is generated one sentence at a time using the **unchanged narrator voice settings** (`Charon` / `edge-tts` `te-IN-MohanNeural`), measured per clip with `ffprobe`, joined with natural pauses (`0.25s`), and used to trigger scene movements. Full audio is always preserved.
- **Auto-Select (`scripts/lib/scene_selector.mjs`):** Respects explicit queue `scene` names; otherwise picks `comparison → bar_race`, `steps → step_by_step`, `one figure → big_number`, plus topic scoring. Never repeats the same scene twice in a row and varies order deterministically per video ID. All `scene_data` numbers must match `script.claims`. Never invents placeholder values (`i + 1`, default `20` people, `"దశ 1"`). Enforces `2+` real values for bars/bill items/timeline/steps/checklist, excludes `coin_counter` completely for non-money or `mood: "serious"` chapters, and restricts `big_number` to number + short unit only.
- **Per-Scene Fallback & Alert (`scripts/lib/animated_renderer.mjs`):** Checks for missing data, JS errors, blank/solid frames (`signalstats`), and text overflows. If any scene fails, it falls back to the legacy HTML slide (`templates/long_video.html` or `templates/go_reel.html`) for **that scene only** and sends a Telegram alert via `sendOpsAlert`.

### Signature "అవ్వ లెక్క" Shorts Format (`config/avva_config.json`, `scripts/lib/avva_lekka.mjs`)
- **Series:** `avva_lekka` ("అవ్వ లెక్క"), `avva_jagratta` ("అవ్వ జాగ్రత్త"), `avva_adigindi` ("అవ్వ అడిగింది").
- **Unit Config:** `₹4,000` monthly pension comparison unit stored strictly in `config/avva_config.json` with its official SERP source (`https://sspensions.ap.gov.in/`). Conversions are computed deterministically in code (`calculateAvvaConversion`), **never** by AI.
- **Dialogue List & 5-Beat Order:** Accepts either `dialogue` lists (`speaker`, `line`, `expression`, `scene`, `on_screen_text`, `scene_data`) converted in exact order, or classic 5-beat fields (`big_number` → `avva_reaction` → `avva_slate` → `avva_punchline` → `question_ending`). Never invents default lines.
- **Moods (`normal` | `serious`):** Topics involving deaths/accidents require `mood: "serious"` — worried/sad faces, soft BGM (`volume: 0.09`), calm slate-grey backdrop, and no coins, waving, laughing, or jokes.
- **Dual Voices:** `narrator` (`Achird`) + optional `avva` (older Telugu female voice: `Gacrux` / `te-IN-ShrutiNeural`). If Avva's voice is unavailable, her lines display as speech bubbles read by the narrator.
- **Neutrality Guard (`scripts/lib/policy_rules.mjs`):** Shared across the queue and `avva_lekka.mjs`. Blocks accusations only against a named person, party, or official; allows generic phrases like `"దొంగ పోలీసు"`.

### Hardening Summary (Parts A–G)
- **Publishing (`scripts/publish.mjs`):** Reels require only current-run `output/reel.mp4` (no `output/card.png` dependency). Marks complete and saves history only when a platform confirms an API ID; alerts & fails if nothing posts; retries only failed platforms next run; attaches `1080×1920` `output/cover.png` as IG `cover_url`; builds captions from title, key lines, closing question, and sources. Example moved to `content/examples/example_rti_rights.json` (`content/queue/` stays empty).
- **Queue Checks (`scripts/lib/script_queue.mjs`, `scripts/lib/policy_rules.mjs`):** Permanently skips only content failures (`schema`, `claims`, `policy`, `ai_fact_check`, `source_mismatch`); retries transient failures (`network`, `sources_network`, `gemini`, `ai_unavailable`, `voice`, `render`). Supports `type: "derived"` claims evaluated strictly in code with verified inputs and rounding mode. Source checks require number + context within 220 chars and support PDFs (`pdftotext` + pure-JS zlib fallback). `data/my_views.json` matches by `topic` as well as `id`.
- **Layout & Contrast (`templates/animated/parts/*.js`):** Zero `fillText(..., maxW)` squeezing, Shorts font floors (`52px` main / `34px` small), auto-sized `pill()` badges with automatic WCAG ≥4.5:1 foreground contrast, instant frame-0 hook visibility, and balanced vertical framing across Shorts scenes.
- **Voice Reliability (`scripts/lib/voice_engine.mjs`):** `synthesizeSpeakerConsistent` keeps one engine per speaker for the whole video (if Gemini fails partway, restarts ALL lines of that speaker with `edge-tts`). Text+voice audio cache (`output/tts_cache/`), `-16 LUFS` loudness matching across narrator and Avva, and `assertAllScenesHaveAudio` blocks partly silent videos.

### Creator "MY VIEW" Lines (`data/my_views.json`)
Added verbatim for `pension`, `land`, `scam`, and `budget`. No pension scripts are added to `content/queue/`.

### Verification, Draft Review & 5-Minute Render Benchmark
- **Tests:** `npm test` → **85 / 85 passing** (`tests/animation_system.test.mjs`, `tests/avva_lekka.test.mjs`, `tests/parts_a_to_f.test.mjs` with mocked Telegram/Instagram/YouTube full publish run, plus all 67 existing tests).
- **10 Draft Scripts Review (`content/drafts/`, `scripts/review_drafts.mjs`):** All 10 illustrative Avva drafts (covering all 3 series, 10 distinct settings including all 6 new ones, `mood: "serious"` road-safety draft, `derived` claims, and `"దొంగ పోలీసు"`) pass schema, Avva, claim-grounding, policy, and 1080×1920 render checks (**10/10 PASS**, 0 overflows, 50 scene PNGs + 10 contact sheets visually inspected in `output/review/`). Live queue `content/queue/` remains **empty**.
- **Samples (`output/samples/`):** Generated via `node scripts/generate_animation_samples.mjs` and `node scripts/generate_avva_samples.mjs` — all 19 core/general scenes in both `1920×1080` and `1080×1920` (PNG + 30fps MP4), `characters_showcase.png`, `avva_expressions_showcase.png`, `avva_settings_showcase.png`, `sample_long.mp4`, `sample_short.mp4`, 3 `SAMPLE` topic Shorts (`sample_short_land.mp4`, `sample_short_scam.mp4`, `sample_short_electricity_bill.mp4`), and 3 silent Avva series Shorts (`sample_avva_lekka.mp4`, `sample_avva_jagratta.mp4`, `sample_avva_adigindi.mp4`).
- **Full 5-Minute Benchmark (`node scripts/benchmark_5min.mjs 3`):**
  - Resolution / FPS: `1920×1080` @ `30 fps`, **9,000 frames (300s)**, 3 parallel Chromium workers on 4 vCPUs (matching GitHub Actions `ubuntu-latest`)
  - Measured Wall-Clock Time: **`278.0s` (`4.63 min`)** — **faster than realtime (`32.4 effective fps`)**
  - Output Size: **`23.0 MB`**
  - GitHub Actions 6-hour limit: **PASS (`1.29%` of limit)**
