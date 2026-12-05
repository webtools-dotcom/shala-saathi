const VERDICTS = new Set(['ok', 'fix', 'reject']);
const OTHER_STATES = /\b(karnataka|gujarat|madhya\s*pradesh|telangana|andhra\s*pradesh|goa|delhi|uttar\s*pradesh|bihar|rajasthan|tamil\s*nadu|kerala|west\s*bengal|punjab|haryana|odisha|jharkhand|chhattisgarh|assam|himachal|uttarakhand|jammu|kashmir|manipur|meghalaya|mizoram|nagaland|sikkim|tripura|arunachal)\b/i;

// Show only the last 4 digits of any 12-digit Aadhaar-like number, anywhere in the result.
export function maskAadhaar(val) {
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

// Hard rules from the official document list. Gemini reads the document; this code has the final say.
export function enforceRules(result, usedAs, rules) {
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

  if (forceReject && result.verdict !== 'reject') {
    result.verdict = 'reject';
    result.checks = [...(result.checks || []), { check: 'Official RTE document rules', result: 'fail', detail: 'This document is in the not-accepted list of the official rules.' }];
  }
  return result;
}
