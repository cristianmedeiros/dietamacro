#!/usr/bin/env node
/**
 * Polite, resumable scraper for TBCA (Tabela Brasileira de Composição de Alimentos - USP/FoRC).
 * Source: https://www.tbca.net.br/base-dados/composicao_alimentos.php?pagina=1..59&atuald=2
 *
 * Usage:
 *   node scripts/scrape-tbca.mjs                # Full 59-page scrape (~5,800 foods)
 *   node scripts/scrape-tbca.mjs --pages=2      # Only first 2 listing pages (quick test)
 *   node scripts/scrape-tbca.mjs --limit=50     # Cap total detail pages fetched
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const INDEX_FILE = path.join(__dirname, '.tbca-index.json');
const CACHE_FILE = path.join(__dirname, '.tbca-progress.jsonl');
const OUTPUT_FILE = path.join(ROOT, 'public', 'data', 'tbca.json');

const BASE_URL = 'https://www.tbca.net.br/base-dados/';
const TOTAL_PAGES = 59;
const CONCURRENCY = 3;
const DELAY_MS = 220;

// CLI args
const args = process.argv.slice(2);
const maxPagesArg = args.find((a) => a.startsWith('--pages='));
const limitArg = args.find((a) => a.startsWith('--limit='));
const MAX_PAGES = maxPagesArg ? Math.min(TOTAL_PAGES, parseInt(maxPagesArg.split('=')[1], 10)) : TOTAL_PAGES;
const MAX_ITEMS = limitArg ? parseInt(limitArg.split('=')[1], 10) : Infinity;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function decodeHtml(str) {
  return str
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&aacute;/g, 'á')
    .replace(/&eacute;/g, 'é')
    .replace(/&iacute;/g, 'í')
    .replace(/&oacute;/g, 'ó')
    .replace(/&uacute;/g, 'ú')
    .replace(/&atilde;/g, 'ã')
    .replace(/&otilde;/g, 'õ')
    .replace(/&acirc;/g, 'â')
    .replace(/&ecirc;/g, 'ê')
    .replace(/&ocirc;/g, 'ô')
    .replace(/&ccedil;/g, 'ç')
    .replace(/&Aacute;/g, 'Á')
    .replace(/&Eacute;/g, 'É')
    .replace(/&Iacute;/g, 'Í')
    .replace(/&Oacute;/g, 'Ó')
    .replace(/&Uacute;/g, 'Ú')
    .replace(/&Atilde;/g, 'Ã')
    .replace(/&Otilde;/g, 'Õ')
    .replace(/&Ccedil;/g, 'Ç')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseBrNumber(raw) {
  if (!raw) return 0;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned || cleaned === 'tr' || cleaned === 'na' || cleaned === '-' || cleaned === 'nd') {
    return 0;
  }
  const num = parseFloat(cleaned.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(num) ? Math.round(num * 10) / 10 : 0;
}

async function fetchWithRetry(url, retries = 3) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'DietaMacro-TBCA-Importer/1.0 (+educational nutrition app)',
          Accept: 'text/html,application/xhtml+xml',
        },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (err) {
      if (attempt === retries) throw err;
      await sleep(attempt * 600);
    }
  }
  return '';
}

function parseListingPage(html) {
  const rows = [];
  const tbodyMatch = html.match(/<tbody>([\s\S]*?)<\/tbody>/i);
  if (!tbodyMatch) return rows;

  const trRegex = /<tr>([\s\S]*?)<\/tr>/gi;
  let trMatch;
  while ((trMatch = trRegex.exec(tbodyMatch[1])) !== null) {
    const tr = trMatch[1];
    const tds = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
    if (tds.length < 4) continue;

    const hrefMatch = tds[0].match(/href=['"]([^'"]*int_composicao_alimentos\.php[^'"]*)['"]/i);
    if (!hrefMatch) continue;

    const code = decodeHtml(tds[0]);
    const name = decodeHtml(tds[1]);
    const group = decodeHtml(tds[3]);
    const href = hrefMatch[1];

    if (code && name && href) {
      rows.push({ code, name, group, href });
    }
  }
  return rows;
}

function parseDetailPage(html, meta) {
  const tableMatch = html.match(/<table[^>]*id=['"]tabela1['"][^>]*>([\s\S]*?)<\/table>/i);
  if (!tableMatch) return null;

  const tableHtml = tableMatch[1];

  // Extract first household measure from <thead> 4th <th> if present
  const ths = [...tableHtml.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/gi)].map((m) => decodeHtml(m[1]));
  const householdMeasure = ths.length >= 4 && ths[3] ? ths[3] : undefined;

  let foundEnergyRow = false;
  let kcal = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  let fiber = 0;
  let sodium = 0;
  let cholesterol = 0;

  const trRegex = /<tr>([\s\S]*?)<\/tr>/gi;
  let trMatch;
  while ((trMatch = trRegex.exec(tableHtml)) !== null) {
    const tds = [...trMatch[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) =>
      decodeHtml(m[1])
    );
    if (tds.length < 3) continue;

    const comp = tds[0].toLowerCase();
    const unit = tds[1].toLowerCase();
    const val100g = parseBrNumber(tds[2]);

    if (comp === 'energia' && unit === 'kcal') {
      foundEnergyRow = true;
      kcal = Math.round(val100g);
    } else if (comp === 'proteína' || comp === 'proteina') protein = val100g;
    else if (comp === 'carboidrato total') carbs = val100g;
    else if (comp === 'lipídios' || comp === 'lipidios') fat = val100g;
    else if (comp === 'fibra alimentar') fiber = val100g;
    else if (comp === 'sódio' || comp === 'sodio') sodium = Math.round(val100g);
    else if (comp === 'colesterol') cholesterol = Math.round(val100g);
  }

  if (!foundEnergyRow) {
    return null;
  }

  const entry = {
    c: meta.code,
    n: meta.name,
    g: meta.group,
    k: kcal,
    p: protein,
    cb: carbs,
    f: fat,
  };
  if (fiber > 0) entry.fb = fiber;
  if (sodium > 0) entry.na = sodium;
  if (cholesterol > 0) entry.ch = cholesterol;
  if (householdMeasure) entry.m = householdMeasure;

  return entry;
}

async function buildIndex() {
  if (MAX_PAGES === TOTAL_PAGES && fs.existsSync(INDEX_FILE)) {
    const cached = JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8'));
    if (Array.isArray(cached) && cached.length > 0) {
      console.log(`Loaded cached TBCA index: ${cached.length} foods.`);
      return cached;
    }
  }

  console.log(`Fetching TBCA listing pages 1..${MAX_PAGES}...`);
  const allRows = [];
  const seen = new Set();

  for (let page = 1; page <= MAX_PAGES; page++) {
    const url = `${BASE_URL}composicao_alimentos.php?pagina=${page}&atuald=2`;
    const html = await fetchWithRetry(url);
    const rows = parseListingPage(html);
    for (const r of rows) {
      if (!seen.has(r.code)) {
        seen.add(r.code);
        allRows.push(r);
      }
    }
    if (page % 5 === 0 || page === MAX_PAGES) {
      console.log(`  Listing page ${page}/${MAX_PAGES} → ${allRows.length} foods indexed`);
    }
    await sleep(DELAY_MS);
  }

  if (MAX_PAGES === TOTAL_PAGES) {
    fs.writeFileSync(INDEX_FILE, JSON.stringify(allRows, null, 2));
  }
  return allRows;
}

async function main() {
  const index = await buildIndex();
  const targetList = index.slice(0, MAX_ITEMS);

  // Load existing checkpointed foods
  const completedMap = new Map();
  if (fs.existsSync(CACHE_FILE)) {
    const lines = fs.readFileSync(CACHE_FILE, 'utf8').split('\n').filter(Boolean);
    for (const line of lines) {
      try {
        const obj = JSON.parse(line);
        if (obj?.c) completedMap.set(obj.c, obj);
      } catch {
        // skip malformed line
      }
    }
    console.log(`Resuming from checkpoint: ${completedMap.size} foods already fetched.`);
  }

  const remaining = targetList.filter((item) => !completedMap.has(item.code));
  console.log(`Fetching details for ${remaining.length} foods (concurrency=${CONCURRENCY})...`);

  const outStream = fs.createWriteStream(CACHE_FILE, { flags: 'a' });
  let cursor = 0;
  let fetchedNow = 0;
  let errors = 0;

  async function worker() {
    while (cursor < remaining.length) {
      const idx = cursor++;
      const item = remaining[idx];
      try {
        let parsed = null;
        for (let attempt = 1; attempt <= 4; attempt++) {
          const html = await fetchWithRetry(`${BASE_URL}${item.href}`);
          parsed = parseDetailPage(html, item);
          if (parsed) break;
          await sleep(attempt * 1000);
        }
        if (parsed) {
          completedMap.set(parsed.c, parsed);
          outStream.write(`${JSON.stringify(parsed)}\n`);
        } else {
          errors++;
          console.warn(`  [WARN] Empty table after retries for ${item.code} (${item.name})`);
        }
        fetchedNow++;
        if (fetchedNow % 50 === 0 || fetchedNow === remaining.length) {
          console.log(
            `  Progress: ${completedMap.size}/${targetList.length} (${errors} errors)`
          );
        }
      } catch (err) {
        errors++;
        console.warn(`  [WARN] Failed ${item.code} (${item.name}): ${err.message}`);
      }
      await sleep(DELAY_MS);
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  outStream.end();

  // Write final sorted public/data/tbca.json
  const finalList = Array.from(completedMap.values()).sort((a, b) =>
    a.n.localeCompare(b.n, 'pt-BR')
  );
  fs.mkdirSync(path.dirname(OUTPUT_FILE), { recursive: true });
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(finalList));

  const sizeKb = Math.round(fs.statSync(OUTPUT_FILE).size / 1024);
  console.log(`\nDone! Wrote ${finalList.length} TBCA foods to ${OUTPUT_FILE} (${sizeKb} KB).`);
}

main().catch((err) => {
  console.error('Fatal error in TBCA scraper:', err);
  process.exit(1);
});
