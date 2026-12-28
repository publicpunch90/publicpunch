// Temporary: shows what the runner can read from candidate pages.
const P = [
  ['https://www.business-standard.com/article/economy-policy/ap-farmers-go-on-crop-holiday-111092700110_1.html', ['1,583', '40,000', '473', '1,110']],
  ['https://www.business-standard.com/article/opinion/g-kishan-reddy-signals-from-konaseema-111101300040_1.html', ['acres', 'quintal', '1,']],
  ['https://www.outlookindia.com/national/stirring-paddy-news-278044', ['1,110', 'acres', '2011', 'lose']],
  ['https://theprint.in/opinion/the-dead-of-nagarjuna-sagar-tell-why-india-needs-greater-adoption-of-salvage-archaeology/1786242/', ['2015', 'nine monuments', 'fourteen', '1000 BCE', 'graves']],
  ['https://livehistoryindia.com/story/eras/nagarjunakondas-secret', ['nine monuments', 'amphitheatre', '6 years', 'hundred']],
  ['https://www.livehistoryindia.com/story/eras/nagarjunakondas-secret', ['nine monuments', 'amphitheatre']],
  ['https://www.theweek.in/wire-updates/national/2025/04/30/del101-culture-ld-buddha-relics.html', ['1927', '1932', 'Sarnath']],
  ['https://www.wisdomlib.org/history/compilation/triveni-journal/d/doc69304.html', ['Sanchi', 'Taj']],
  ['https://en.wikipedia.org/wiki/Hyderabad_Funds_Case', ['35', '2019', '1948']],
  ['https://en.wikipedia.org/wiki/Duggirala_Gopalakrishnayya', ['imprison', 'arrest']],
];
for (const [u, keys] of P) {
  try {
    const r = await fetch(u, { headers: { 'User-Agent': 'PublicPunchFactChecker/1.0 (+https://github.com/publicpunch90/publicpunch)' }, signal: AbortSignal.timeout(12000) });
    const t = (await r.text()).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    console.log(`\nPROBE ${r.status} ${t.length} ${u}`);
    for (const k of keys) { const i = t.toLowerCase().indexOf(k.toLowerCase()); console.log(`  [${k}] ${i < 0 ? 'none' : t.slice(Math.max(0, i - 110), i + 130)}`); }
  } catch (e) { console.log(`\nPROBE ERR ${u} ${e.message}`); }
}
