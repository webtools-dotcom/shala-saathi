import express from 'express';
import { fileURLToPath } from 'node:url';
import { MODEL } from './lib/gemini.js';
import { rules, schools } from './lib/rules.js';
import chat from './routes/chat.js';
import eligibility from './routes/eligibility.js';
import schoolRoutes from './routes/schools.js';
import documents from './routes/documents.js';

const dir = fileURLToPath(new URL('.', import.meta.url));
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '12mb' }));
app.use(express.static(dir + 'public'));

app.get('/api/health', (req, res) => res.json({ ok: true, model: MODEL, schools: schools.length }));
app.get('/api/rules', (req, res) => res.json(rules));
app.use('/api', chat, eligibility, schoolRoutes, documents);
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.get(/^\/(?!api)[^.]*$/, (req, res) => res.sendFile(dir + 'public/index.html'));

// Bad JSON / too-large bodies come with a 4xx status; anything else is a 500 without internals.
app.use((err, req, res, next) => {
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? 'Server error' : err.type === 'entity.too.large' ? 'File is too large' : 'Bad request' });
});

const port = process.env.PORT || 8080;
if (!process.env.VERCEL) {
  app.listen(port, () => console.log(`Shala Saathi on http://localhost:${port}`));
}

export default app;
