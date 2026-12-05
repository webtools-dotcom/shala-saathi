import { Router } from 'express';
import { Type } from '@google/genai';
import { ai, MODEL } from '../lib/gemini.js';
import { rules, docPrompt } from '../lib/rules.js';

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const MAX_BASE64_LEN = 10 * 1024 * 1024;
const LANG_NAMES = { mr: 'Marathi', hi: 'Hindi', en: 'English' };
const VERDICTS = new Set(['ok', 'fix', 'reject']);
const OTHER_STATES = /\b(karnataka|gujarat|madhya\s*pradesh|telangana|andhra\s*pradesh|goa|delhi|uttar\s*pradesh|bihar|rajasthan|tamil\s*nadu|kerala|west\s*bengal|punjab|haryana|odisha|jharkhand|chhattisgarh|assam|himachal|uttarakhand|jammu|kashmir|manipur|meghalaya|mizoram|nagaland|sikkim|tripura|arunachal)\b/i;

const DOC_CHECK_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    document_type: { type: Type.STRING },
    used_as: { type: Type.STRING },
    extracted: {
      type: Type.OBJECT,
      properties: {
        holder_name: { type: Type.STRING, nullable: true },
        date_of_birth: { type: Type.STRING, nullable: true },
        address: { type: Type.STRING, nullable: true },
        issuing_office: { type: Type.STRING, nullable: true },
        issuing_state: { type: Type.STRING, nullable: true },
        issue_date: { type: Type.STRING, nullable: true },
        annual_income_inr: { type: Type.NUMBER, nullable: true },
        category: { type: Type.STRING, nullable: true },
        disability_percent: { type: Type.NUMBER, nullable: true },
      },
    },
    checks: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          check: { type: Type.STRING },
          result: { type: Type.STRING, enum: ['pass', 'warn', 'fail', 'unknown'] },
          detail: { type: Type.STRING },
        },
        required: ['check', 'result', 'detail'],
      },
    },
    verdict: { type: Type.STRING, enum: ['ok', 'fix', 'reject'] },
    explanation_for_parent: { type: Type.STRING },
    next_step: { type: Type.STRING },
  },
  required: ['document_type', 'used_as', 'extracted', 'checks', 'verdict', 'explanation_for_parent', 'next_step'],
};

const CROSS_CHECK_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    mismatches: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          field: { type: Type.STRING, enum: ['child_name', 'parent_name', 'dob', 'address'] },
          values: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                docId: { type: Type.STRING },
                value: { type: Type.STRING },
              },
              required: ['docId', 'value'],
            },
          },
          severity: { type: Type.STRING, enum: ['warn', 'fail'] },
          advice: { type: Type.STRING },
        },
        required: ['field', 'values', 'severity', 'advice'],
      },
    },
    summary: { type: Type.STRING },
  },
  required: ['mismatches', 'summary'],
};

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

function maskAadhaar(val) {
  if (typeof val === 'string') {
    return val.replace(/\b(\d{4})[\s-]?(\d{4})[\s-]?(\d{4})\b/g, 'XXXX XXXX $3');
  }
  if (Array.isArray(val)) return val.map(maskAadhaar);
  if (val && typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) out[k] = maskAadhaar(v);
    return out;
  }
  return val;
}

function enforceRules(result, usedAs) {
  if (!VERDICTS.has(result.verdict)) result.verdict = 'fix';
  const usedRule = rules.documents.find(d => d.id === usedAs);
  const docType = String(result.document_type || '').toLowerCase();
  const office = String(result.extracted?.issuing_office || '').toLowerCase();
  const state = String(result.extracted?.issuing_state || '').toLowerCase();
  const notAccepted = (usedRule?.not_accepted || []).join(' ').toLowerCase();

  let forceReject = false;
  if (usedAs === 'residence_proof') {
    if (/\bgas\b|lpg|cylinder/.test(docType) || /(private|co-?operative)\s*bank/.test(docType) || /notaris|unregistered.*rent/.test(docType)) {
      forceReject = true;
    }
  }
  if (usedAs === 'income_certificate') {
    if (/corporator|gram\s*sevak|nagar\s*sevak|self[- ]?declaration/.test(`${docType} ${office}`)) {
      forceReject = true;
    }
    if (typeof result.extracted?.annual_income_inr === 'number' && result.extracted.annual_income_inr >= 100000) {
      forceReject = true;
    }
  }
  if (state && !/maharashtra|\bmh\b/i.test(state) && OTHER_STATES.test(state) && /another\s*state/.test(notAccepted)) {
    forceReject = true;
  }

  if (forceReject) result.verdict = 'reject';
  return result;
}

export async function checkDocument({ docId, usedAs, imageBase64, mimeType, family = {}, lang = 'en' }) {
  const docRule = rules.documents.find(d => d.id === docId);
  if (!docRule) throw httpError(400, `Invalid docId: ${docId}`);

  const targetAs = usedAs || docId;
  const usedRule = rules.documents.find(d => d.id === targetAs);
  if (!usedRule) throw httpError(400, `Invalid usedAs: ${targetAs}`);

  if (!ALLOWED_MIMES.has(mimeType)) {
    throw httpError(400, `Unsupported mimeType. Allowed: ${[...ALLOWED_MIMES].join(', ')}`);
  }
  if (typeof imageBase64 !== 'string' || !imageBase64.trim()) {
    throw httpError(400, 'imageBase64 is required');
  }
  const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '');
  if (cleanBase64.length > MAX_BASE64_LEN) {
    throw httpError(400, 'File is too large (max ~10 MB)');
  }

  const langName = LANG_NAMES[lang] || 'English';
  const f = family || {};
  const promptText =
    `Parent details: child name ${f.childName || 'not provided'}, ` +
    `date of birth ${f.dob || 'not provided'}, ` +
    `parent name ${f.parentName || 'not provided'}, ` +
    `category ${f.category || 'not provided'}, ` +
    `address ${f.address || 'not provided'}. ` +
    `Language for the explanation: ${langName}. ` +
    `This document is being used as: ${targetAs} (${usedRule.name}). Check it now.`;

  let resp;
  try {
    resp = await ai.models.generateContent({
      model: MODEL,
      contents: [{
        role: 'user',
        parts: [
          { inlineData: { mimeType, data: cleanBase64 } },
          { text: promptText },
        ],
      }],
      config: {
        systemInstruction: docPrompt,
        responseMimeType: 'application/json',
        responseSchema: DOC_CHECK_SCHEMA,
        temperature: 0.2,
      },
    });
    const parsed = JSON.parse(resp.text);
    const masked = maskAadhaar(enforceRules(parsed, targetAs));
    return {
      ...masked,
      docId,
      usedAs: targetAs,
      checkedAt: new Date().toISOString(),
    };
  } catch (err) {
    console.error('check-document error:', err);
    throw httpError(502, 'Could not read the document, please try again');
  }
}

const router = Router();

router.post('/check-document', async (req, res) => {
  try {
    const result = await checkDocument(req.body || {});
    res.json(result);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Server error' });
  }
});

router.post('/cross-check', async (req, res) => {
  const { extracted, family = {}, lang = 'en' } = req.body || {};
  if (!Array.isArray(extracted) || extracted.length < 2) {
    return res.status(400).json({ error: 'At least 2 extracted documents are required for cross-check' });
  }

  const langName = LANG_NAMES[lang] || 'English';
  const systemInstruction = `You are Shala Saathi, a Maharashtra RTE 25% admission document checker.
Compare child_name, parent_name, dob, and address across ALL extracted documents (and against the parent's application details).
Rules:
- Treat Marathi/English transliteration differences (e.g. "Aarav" vs "आरव") and minor middle-name/initial differences carefully: transliteration alone is NOT a mismatch; minor spelling differences (e.g. "Arav" vs "Aarav") are severity "warn"; clear name, date, or address conflicts are severity "fail".
- In "advice" and "summary", write in ${langName} in short, simple sentences (Class 5 reading level).
- Mention in one simple sentence why a mismatch matters (for example, RTE applications are rejected after selection if names, dates of birth, or addresses do not match across documents).
- In "advice", tell the parent which specific document to get corrected and at which office (e.g., Gram Panchayat / Municipal Corporation for birth certificate, Aadhaar Seva Kendra for Aadhaar, Tehsildar / Maha e-Seva Kendra for income/caste certificate, Ration office / electricity office for residence proof).
- Never repeat full Aadhaar numbers; show only the last 4 digits.`;

  const userPrompt = `Parent application details: ${JSON.stringify(family)}\nExtracted documents:\n${JSON.stringify(extracted, null, 2)}`;

  try {
    const resp = await ai.models.generateContent({
      model: MODEL,
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: CROSS_CHECK_SCHEMA,
        temperature: 0.2,
      },
    });
    const parsed = maskAadhaar(JSON.parse(resp.text));
    res.json(parsed);
  } catch (err) {
    console.error('cross-check error:', err);
    res.status(502).json({ error: 'Could not cross-check documents, please try again' });
  }
});

export default router;
