import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = f => readFileSync(root + f, 'utf8');

const rulesText = read('rules.json');
export const rules = JSON.parse(rulesText);

// Minimal CSV parser: handles double-quoted fields with commas and "" escapes.
function parseCsv(text) {
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.some(Boolean));
}

const [header, ...lines] = parseCsv(read('schools.csv'));
export const schools = lines
  .map(r => Object.fromEntries(header.map((h, i) => [h.trim(), (r[i] ?? '').trim()])))
  .map(s => ({ ...s, lat: parseFloat(s.lat), lng: parseFloat(s.lng), rte_seats: s.rte_seats ? Number(s.rte_seats) : null }))
  .filter(s => Number.isFinite(s.lat) && Number.isFinite(s.lng));

const md = read('gemini-doc-check-prompt.md');
const system = md.split('## SYSTEM')[1].split(/\n## /)[0].trim();
export const docPrompt = system.replace('<paste the full contents of rules.json here>', rulesText.trim());
