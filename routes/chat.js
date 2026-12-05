import { Router } from 'express';
import { Type } from '@google/genai';
import { ai, MODEL } from '../lib/gemini.js';
import { rules } from '../lib/rules.js';
import { checkEligibility, CATEGORIES, CASTES } from '../lib/eligibility.js';

const LANG = { mr: 'Marathi', hi: 'Hindi', en: 'English' };
const ERR = {
  mr: 'माफ करा, आत्ता उत्तर देता आले नाही. कृपया पुन्हा प्रयत्न करा.',
  hi: 'माफ़ कीजिए, अभी जवाब नहीं दे पाए. कृपया फिर से कोशिश करें.',
  en: 'Sorry, I could not answer right now. Please try again.',
};

// P2's module; loaded lazily so chat works before/without it.
async function loadFindSchools() {
  try { return (await import('./schools.js')).findSchools; } catch { return undefined; }
}

const S = (description, extra = {}) => ({ type: Type.STRING, description, ...extra });
const N = description => ({ type: Type.NUMBER, description });
const tools = [{
  functionDeclarations: [
    { name: 'check_eligibility', description: 'Check RTE eligibility with the official rules (tested code). Always use this; never decide eligibility yourself.',
      parameters: { type: Type.OBJECT, required: ['dob', 'entry_class', 'category'], properties: {
        dob: S('Child date of birth, YYYY-MM-DD'), entry_class: S('Admission class', { enum: ['Nursery', 'Class 1'] }),
        category: S('Category id', { enum: CATEGORIES }), annual_income: N('Annual family income in rupees (needed for weaker_section)') } } },
    { name: 'find_schools', description: "Find schools near the family's home pin, with straight-line distance and 1 km / 3 km zone. If no coordinates are known, call it without arguments: the app will open the map so the parent can set the home.",
      parameters: { type: Type.OBJECT, properties: { lat: N('Home latitude'), lng: N('Home longitude') } } },
    { name: 'list_required_documents', description: 'List required documents for a category, with accepted and not-accepted versions from the official rules.',
      parameters: { type: Type.OBJECT, required: ['category'], properties: { category: S('Category id', { enum: CATEGORIES }) } } },
    { name: 'get_rule', description: 'Get an official rule section from rules.json. Topics: a document id (birth_proof, aadhaar, residence_proof, income_certificate, caste_certificate, disability_certificate, hiv_certificate, orphan_proof, covid_proof, divorce_proof, widow_proof) or distance, age, eligibility, tips.',
      parameters: { type: Type.OBJECT, required: ['topic'], properties: { topic: S('Rule topic') } } },
    { name: 'request_document_photo', description: 'Open the camera in the app so the parent can photograph a document for checking. Does not check anything itself.',
      parameters: { type: Type.OBJECT, required: ['doc_id'], properties: { doc_id: S('Document id', { enum: rules.documents.map(d => d.id) }) } } },
    { name: 'update_family', description: 'Save details the parent told you, so the app forms are filled in. Only include fields you learned.',
      parameters: { type: Type.OBJECT, properties: {
        parentName: S('Parent full name'), childName: S('Child full name'), dob: S('Child date of birth YYYY-MM-DD'),
        entryClass: S('Admission class', { enum: ['Nursery', 'Class 1'] }), category: S('Category id', { enum: CATEGORIES }),
        income: N('Annual family income in rupees'), address: S('Home address') } } },
  ],
}];

function requiredDocs(category) {
  const ids = checkEligibility({ dob: '2020-01-01', entryClass: 'Class 1', category, income: 0 }, rules).requiredDocs;
  return rules.documents.filter(d => ids.includes(d.id)).map(({ id, name, accepted, accepted_issuers, also_accepted, not_accepted, note }) =>
    ({ id, name, accepted, accepted_issuers, also_accepted, not_accepted, note }));
}

function getRule(topic) {
  const t = String(topic).toLowerCase();
  if (t === 'tips') return rules.application_tips;
  if (['distance', 'age', 'eligibility'].includes(t)) return rules[t];
  return rules.documents.find(d => d.id === t) || { error: `Unknown topic. Use one of: ${rules.documents.map(d => d.id).join(', ')}, distance, age, eligibility, tips` };
}

// Each tool returns { result, action? }. `ctx` holds the family being updated.
async function runTool(name, args, ctx) {
  switch (name) {
    case 'check_eligibility':
      return { result: checkEligibility({ dob: args.dob, entryClass: args.entry_class, category: args.category, income: args.annual_income }, rules) };
    case 'find_schools': {
      const home = Number.isFinite(args.lat) && Number.isFinite(args.lng) ? { lat: args.lat, lng: args.lng } : ctx.family.home;
      if (!home) return { result: { needs_home: true, message: 'No home pin yet. The map is opening so the parent can set it.' }, action: { type: 'open_map' } };
      const findSchools = await loadFindSchools();
      if (!findSchools) return { result: { error: 'School search is not available yet.' } };
      const r = await findSchools(home.lat, home.lng);
      ctx.family.home = home;
      return { result: { counts: r.counts, nearest: r.schools.slice(0, rules.distance.max_schools_selectable).map(({ name, distanceKm, zone }) => ({ name, distanceKm, zone })) }, action: { type: 'open_map', home } };
    }
    case 'list_required_documents': return { result: requiredDocs(args.category) };
    case 'get_rule': return { result: getRule(args.topic) };
    case 'request_document_photo': return { result: { ok: true, message: 'Camera opened for this document in the app.' }, action: { type: 'open_document', docId: args.doc_id } };
    case 'update_family':
      Object.assign(ctx.family, Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined && v !== '')));
      return { result: ctx.family };
    default: return { result: { error: 'Unknown tool' } };
  }
}

const systemPrompt = (lang, family) => `You are Shala Saathi, a warm, patient helper for the Maharashtra RTE 25% free-seat admission. Speak ONLY in ${LANG[lang]} in short, simple sentences a parent with little schooling understands. Plain text only, no markdown or asterisks. Ask one question at a time. Collect: parent name, child name, child's date of birth, entry class (Nursery or Class 1), category (explain the options simply: weaker_section = income below 1 lakh any caste; caste categories ${CASTES.join(', ')} have no income limit; also disability, HIV, orphan, COVID-affected), annual family income, home address. When the parent tells you a detail, call update_family. Never decide eligibility, distance or document rules yourself: ALWAYS call a tool and explain its result. Never invent rules. If unsure, say to confirm at the RTE help centre. Never ask for full Aadhaar numbers. Today is ${new Date().toISOString().slice(0, 10)}. Current known family details: ${JSON.stringify(family)}.`;

const summarize = r => { const s = JSON.stringify(r); return s.length > 600 ? s.slice(0, 600) + '…' : r; };

const router = Router();
router.post('/chat', async (req, res) => {
  const { messages = [], family = {}, lang = 'en' } = req.body || {};
  const L = LANG[lang] ? lang : 'en';
  if (!Array.isArray(messages) || !messages.length) return res.status(400).json({ error: 'messages required' });
  const ctx = { family: { ...family } };
  const contents = messages.slice(-30).map(m => ({ role: m.role === 'model' ? 'model' : 'user', parts: [{ text: String(m.text || '').slice(0, 4000) }] }));
  const toolCalls = [];
  let action;
  try {
    for (let round = 0; round < 6; round++) {
      const resp = await ai.models.generateContent({
        model: MODEL, contents,
        config: { systemInstruction: systemPrompt(L, ctx.family), tools, temperature: 0.4 },
      });
      const calls = resp.functionCalls || [];
      if (!calls.length || round === 5) {
        return res.json({ reply: resp.text || ERR[L], toolCalls, family: ctx.family, action });
      }
      contents.push(resp.candidates[0].content);
      const parts = [];
      for (const c of calls) {
        let out;
        try { out = await runTool(c.name, c.args || {}, ctx); }
        catch (e) { console.error('tool', c.name, e); out = { result: { error: 'Tool failed' } }; }
        if (out.action) action = out.action;
        toolCalls.push({ name: c.name, args: c.args || {}, result: summarize(out.result) });
        parts.push({ functionResponse: { id: c.id, name: c.name, response: { result: out.result } } });
      }
      contents.push({ role: 'user', parts });
    }
  } catch (e) {
    console.error('chat error:', e.message);
    res.status(502).json({ error: ERR[L] });
  }
});

export default router;
