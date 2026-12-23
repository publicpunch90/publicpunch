# Automated Civic Card Starter Kit

Generates clean, flat `1080x1350` bilingual (English + Telugu) PNG cards from JSON data using Playwright and GitHub Actions.

## Local Quickstart

```bash
npm install
npx playwright install chromium
npm run render
```

The rendered image will be saved to `output/card.png`.

## Next Steps
1. Replace `data/sample_data.json` with a fetcher script that pulls AP GOIR / MPLADS eSAKSHI data and outputs JSON.
2. Add a final step in `.github/workflows/generate_cards.yml` to push `output/card.png` to your Telegram bot or Instagram Graph API.
