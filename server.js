import express from 'express';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MODEL } from './lib/gemini.js';
import { rules, schools } from './lib/rules.js';

const dir = fileURLToPath(new URL('.', import.meta.url));
const app = express();
app.use(express.json({ limit: '12mb' }));
app.use(express.static(dir + 'public'));

app.get('/api/health', (req, res) => res.json({ ok: true, model: MODEL, schools: schools.length }));
app.get('/api/rules', (req, res) => res.json(rules));

for (const name of ['chat', 'eligibility', 'schools', 'documents']) {
  const file = `${dir}routes/${name}.js`;
  if (!existsSync(file)) { console.warn(`routes/${name}.js missing, skipped`); continue; }
  try { app.use('/api', (await import(`./routes/${name}.js`)).default); }
  catch (e) { console.warn(`routes/${name}.js failed to load, skipped:`, e.message); }
}

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.get(/^\/(?!api)[^.]*$/, (req, res) => res.sendFile(dir + 'public/index.html'));
app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: err.message || 'Server error' }); });

const port = process.env.PORT || 8080;
app.listen(port, () => console.log(`Shala Saathi on http://localhost:${port}`));
