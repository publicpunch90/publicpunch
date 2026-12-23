import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { fetchRelevantBackground } from './fetch_city_bg.mjs';

const CONFIG = {
  goirUrl: 'https://goir.ap.gov.in/',
  userAgent:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  timeoutMs: 60000,
  maxGotoAttempts: 2,
  selectors: {
    startupPopup: '#startupPopup',
    searchButton: '#BtnSearch',
    tableRows: 'table tr',
    pdfLinks:
      'a[href*="downloadFile" i], a[href$=".pdf" i], a[href*="download" i], a[href*="pdf" i], a[onclick*="pdf" i], a[onclick*="download" i]'
  },
  goTextRegex: /(?:G\.O\.\s*\(?(?:Rt|Ms)\)?|\b(?:RT|MS)-\d+\b)/i,
  spendingKeywords: [
    'sanction',
    'budget release',
    'bro',
    'additional funds',
    'release of funds',
    'expenditure',
    'protocol',
    'reimbursement',
    'grant-in-aid',
    'advance',
    'rs.',
    'lakh',
    'lakhs',
    'crore',
    'crores',
    'rupees'
  ],
  geminiModel: 'gemini-3.5-flash-lite',
  geminiImageModel: process.env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-lite-image',
  latestGoPath: path.resolve('data/latest_go.json'),
  bgImagePath: path.resolve('data/bg_image.png'),
  seenGosPath: path.resolve('data/seen_gos.json')
};

/** Load previously processed GO identifiers from disk. */
function loadSeenGos() {
  try {
    if (!fs.existsSync(CONFIG.seenGosPath)) {
      return new Set();
    }
    const raw = JSON.parse(fs.readFileSync(CONFIG.seenGosPath, 'utf-8'));
    return new Set(Array.isArray(raw) ? raw : []);
  } catch {
    return new Set();
  }
}

/** Persist processed GO identifiers to disk. */
function saveSeenGos(seenSet) {
  fs.mkdirSync(path.dirname(CONFIG.seenGosPath), { recursive: true });
  fs.writeFileSync(CONFIG.seenGosPath, JSON.stringify([...seenSet], null, 2));
}

/** Check whether row text contains any configured spending keyword. */
function hasSpendingKeyword(text) {
  const lower = text.toLowerCase();
  return CONFIG.spendingKeywords.some((kw) => lower.includes(kw));
}

/** Dismiss startup modal if present and submit the default search form. */
async function loadSearchResults(page) {
  await page.evaluate((popupSelector) => {
    const pop = document.querySelector(popupSelector);
    if (pop) pop.style.display = 'none';
    document.querySelectorAll('.modal-backdrop').forEach((el) => el.remove());
  }, CONFIG.selectors.startupPopup);

  const searchBtn = page.locator(CONFIG.selectors.searchButton);
  if ((await searchBtn.count()) > 0) {
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {}),
      searchBtn.click()
    ]);
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  }
}

/** Scrape candidate GO rows that contain a PDF/download link or G.O.(Rt|Ms) text. */
async function collectCandidateRows(page) {
  const rawRows = await page.evaluate(
    ({ tableRowsSelector, pdfLinksSelector }) => {
      const rows = Array.from(document.querySelectorAll(tableRowsSelector));
      return rows
        .map((row, index) => {
          // Skip outer layout/form rows that contain nested tables
          if (row.querySelector('table')) return null;
          const text = (row.innerText || row.textContent || '').replace(/\s+/g, ' ').trim();
          const linkEl = row.querySelector(pdfLinksSelector) || row.querySelector('a[href]');
          const href = linkEl ? linkEl.getAttribute('href') || linkEl.href || '' : '';
          return { index, text, href };
        })
        .filter((item) => item && item.text.length > 0 && item.href.length > 0);
    },
    {
      tableRowsSelector: CONFIG.selectors.tableRows,
      pdfLinksSelector: CONFIG.selectors.pdfLinks
    }
  );

  return rawRows.filter((row) => {
    const hasPdfLink = /downloadFile|\.pdf(\?|$)|download|pdf/i.test(row.href);
    const hasGoText = CONFIG.goTextRegex.test(row.text);
    return hasPdfLink || hasGoText;
  });
}

/** Download PDF either via direct HTTP request or Playwright download event (for javascript:downloadFile). */
async function fetchCandidatePdf(page, context, match) {
  if (/^https?:/i.test(match.href)) {
    const pdfResponse = await context.request.get(match.href, {
      timeout: CONFIG.timeoutMs
    });
    if (!pdfResponse.ok()) {
      throw new Error(`HTTP ${pdfResponse.status()}`);
    }
    return { buffer: await pdfResponse.body(), sourceUrl: match.href };
  }

  const tempPdfPath = path.resolve(`data/temp_${Date.now()}.pdf`);
  try {
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: CONFIG.timeoutMs }),
      page.evaluate(
        ({ tableRowsSelector, pdfLinksSelector, rowIndex }) => {
          const rows = Array.from(document.querySelectorAll(tableRowsSelector));
          const row = rows[rowIndex];
          const linkEl = row?.querySelector(pdfLinksSelector) || row?.querySelector('a[href]');
          if (!linkEl) throw new Error('Download link element not found.');
          linkEl.click();
        },
        {
          tableRowsSelector: CONFIG.selectors.tableRows,
          pdfLinksSelector: CONFIG.selectors.pdfLinks,
          rowIndex: match.index
        }
      )
    ]);

    await download.saveAs(tempPdfPath);
    const buffer = fs.readFileSync(tempPdfPath);
    const dlUrl = download.url();
    const sourceUrl = /^https?:/i.test(dlUrl) ? dlUrl : CONFIG.goirUrl;
    return { buffer, sourceUrl };
  } finally {
    if (fs.existsSync(tempPdfPath)) {
      fs.unlinkSync(tempPdfPath);
    }
  }
}

/** Send PDF bytes inline to Gemini 2.5 Flash and request strict JSON output. */
async function analyzePdfWithGemini(pdfBuffer, rowText, apiKey) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${CONFIG.geminiModel}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const prompt = [
    'You are a strictly neutral, non-partisan public finance analyst.',
    'Read the attached Andhra Pradesh Government Order (GO) PDF (digital or scanned) and extract structured data.',
    'Rules:',
    '- Strictly neutral and factual tone. Never editorialize or take a political stance.',
    '- Never invent, estimate, or alter any numbers, dates, GO numbers, or department names.',
    '- If this order does NOT sanction, release, allocate, or reimburse public funds/expenditure, set "is_spending_order" to false and "amount_display" to "".',
    '- Use 100% PURE Telugu script (Unicode U+0C00–U+0C7F) for all Telugu text fields. NEVER mix in Hindi/Devanagari (e.g. प्रस्ताव), Tamil, Kannada, Malayalam, or any other Indian script characters.',
    '- Return ONLY valid JSON matching these exact keys:',
    '  is_spending_order (boolean),',
    '  city (string, English name of the specific city, town, or district mentioned in this GO, e.g. "Kurnool", "Vijayawada", "Visakhapatnam", "Tirupati", or "Amaravati", or "" if none — do NOT put "Andhra Pradesh"),',
    '  bg_queries (array of 2-4 concise English Wikipedia article titles/search terms for a strictly RELEVANT background photo of the exact project, landmark, infrastructure, building, or place in this GO, ordered MOST specific first. NEVER include "Andhra Pradesh" alone, and NEVER suggest Tirumala Temple unless the GO is actually about Tirumala/TTD),',
    '  hook_te (string, crisp short neutral Telugu hook ONCE only, max 4 words, e.g. "మీకు తెలుసా?" or "ఇది మీకు తెలుసా?"),',
    '  badge (string, Telugu badge e.g. "ఏపీ ప్రభుత్వం • G.O.Rt." or "ఏపీ ప్రభుత్వం • G.O.Ms."),',
    '  date (string, Telugu date e.g. "23 డిసెంబర్ 2026"),',
    '  go_number (string, e.g. "G.O.Rt.No. 414"),',
    '  department (string, concise Telugu department name),',
    '  amount_display (string, Telugu amount e.g. "₹52.22 లక్షలు" or "₹12.50 కోట్లు", empty string if none),',
    '  order_type (string, Telugu label e.g. "నిధుల విడుదల / మంజూరు"),',
    '  headline_te (string, crisp 1-sentence neutral Telugu headline; do NOT repeat hook_te),',
    '  summary_te (string, 1-2 crisp, clear, non-repetitive neutral Telugu sentences explaining what was sanctioned and why; do NOT repeat hook_te or copy headline_te word-for-word),',
    '  disclaimer (string, e.g. "ఇది మంజూరు/విడుదల చేసిన మొత్తం; అదే రోజున నగదు ఖర్చు అయినట్టు కాదు."),',
    '  background_prompt (string, short editorial photo prompt depicting the city, town, or civic sector mentioned in this GO)',
    '',
    `Table row context: ${rowText}`
  ].join('\n');

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType: 'application/pdf',
                data: pdfBuffer.toString('base64')
              }
            }
          ]
        }
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.1
      }
    })
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gemini API HTTP ${response.status}: ${errText}`);
  }

  const payload = await response.json();
  const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error('Gemini API returned an empty response.');
  }

  return JSON.parse(rawText);
}

/** Generate an optional city/town background PNG using Gemini image generation. */
async function generateBackgroundImage(prompt, apiKey) {
  if (!prompt?.trim()) return;
  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${CONFIG.geminiImageModel}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseModalities: ['IMAGE'] }
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      console.log(
        `Skipping background image (${CONFIG.geminiImageModel} HTTP ${response.status}): ${errText.slice(0, 180)}`
      );
      return;
    }

    const payload = await response.json();
    const imgPart = payload?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
    if (!imgPart?.inlineData?.data) {
      console.log('Skipping background image: response did not include inline image data.');
      return;
    }

    fs.mkdirSync(path.dirname(CONFIG.bgImagePath), { recursive: true });
    fs.writeFileSync(CONFIG.bgImagePath, Buffer.from(imgPart.inlineData.data, 'base64'));
    console.log(`Saved background image to ${CONFIG.bgImagePath}`);
  } catch (error) {
    console.log(`Skipping background image due to error: ${error.message}`);
  }
}

async function main() {
  // Always clear stale artifacts before starting a fresh fetch
  fs.rmSync(CONFIG.latestGoPath, { force: true });
  fs.rmSync(CONFIG.bgImagePath, { force: true });
  fs.rmSync(path.resolve('data/bg_image.jpg'), { force: true });

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    console.error('Error: GEMINI_API_KEY is not set.');
    process.exit(1);
  }

  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      userAgent: CONFIG.userAgent,
      ignoreHTTPSErrors: true
    });
    const page = await context.newPage();

    console.log(`Opening ${CONFIG.goirUrl}...`);
    let lastGotoError;
    for (let attempt = 1; attempt <= CONFIG.maxGotoAttempts; attempt++) {
      try {
        await page.goto(CONFIG.goirUrl, {
          waitUntil: 'domcontentloaded',
          timeout: CONFIG.timeoutMs
        });
        lastGotoError = null;
        break;
      } catch (err) {
        lastGotoError = err;
        console.log(`Attempt ${attempt}/${CONFIG.maxGotoAttempts} failed: ${err.message}`);
        if (attempt < CONFIG.maxGotoAttempts) {
          await page.waitForTimeout(3000);
        }
      }
    }
    if (lastGotoError) {
      throw lastGotoError;
    }
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    await loadSearchResults(page);

    const candidates = await collectCandidateRows(page);
    if (candidates.length === 0) {
      throw new Error('Zero GO rows found on AP GOIR.');
    }

    const seenGos = loadSeenGos();

    const match = candidates.find((row) => {
      const key = row.href || row.text;
      return !seenGos.has(key) && hasSpendingKeyword(row.text);
    });

    if (!match) {
      console.log('No new spending GO candidate found. Exiting cleanly.');
      return;
    }

    console.log(`Downloading candidate PDF (${match.href})...`);
    const { buffer: pdfBuffer, sourceUrl } = await fetchCandidatePdf(page, context, match);
    if (!pdfBuffer || pdfBuffer.length === 0) {
      throw new Error('Downloaded PDF is empty.');
    }

    console.log(`Summarizing PDF with ${CONFIG.geminiModel}...`);
    const summary = await analyzePdfWithGemini(pdfBuffer, match.text, apiKey);

    if (!summary.is_spending_order || !summary.amount_display?.trim()) {
      console.log('Order is not a spending GO or has no amount_display. Skipping.');
      seenGos.add(match.href || match.text);
      saveSeenGos(seenGos);
      return;
    }

    // Prefer free strictly relevant, copyright-safe photo from Wikimedia Commons; fall back to Gemini image generation
    const bgMeta = await fetchRelevantBackground(
      {
        queries: summary.bg_queries,
        city: summary.city,
        context: `${match.text} ${summary.background_prompt || ''}`
      },
      path.resolve('data/bg_image.jpg')
    );
    if (!bgMeta) {
      await generateBackgroundImage(summary.background_prompt, apiKey);
    }

    const outputData = {
      ...summary,
      bg_checked: true,
      bg_credit: bgMeta?.credit || '',
      bg_license: bgMeta?.license || '',
      bg_author: bgMeta?.author || '',
      bg_source_url: bgMeta?.sourceUrl || '',
      source: 'goir.ap.gov.in',
      source_url: sourceUrl
    };

    fs.mkdirSync(path.dirname(CONFIG.latestGoPath), { recursive: true });
    fs.writeFileSync(CONFIG.latestGoPath, JSON.stringify(outputData, null, 2));

    seenGos.add(match.href || match.text);
    saveSeenGos(seenGos);

    console.log(`Saved latest spending GO to ${CONFIG.latestGoPath}`);
  } catch (error) {
    console.error(`Fetch failed: ${error.message}`);
    process.exitCode = 1;
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
  }
}

await main();
