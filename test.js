import assert from 'node:assert/strict';
import { rules, schools } from './lib/rules.js';
import { ageOn, checkEligibility } from './lib/eligibility.js';
import { haversineKm, nearbySchools, classify } from './lib/distance.js';
import { enforceRules, maskAadhaar } from './lib/documentRules.js';

// Eligibility: age on the cut-off date, income limit, category documents
const base = { dob: '2020-08-14', entryClass: 'Class 1', category: 'weaker_section', income: 72000 };
assert.equal(ageOn('2020-08-14', '2026-12-31'), 6);
assert.equal(ageOn('2020-12-31', '2026-12-31'), 6);
assert.equal(ageOn('2021-01-01', '2026-12-31'), 5);
assert.equal(checkEligibility(base, rules).eligible, true);
assert.equal(checkEligibility({ ...base, entryClass: 'Nursery' }, rules).checks[0].pass, false);
assert.equal(checkEligibility({ ...base, income: 99999 }, rules).eligible, true);
assert.equal(checkEligibility({ ...base, income: 100000 }, rules).eligible, false);
assert.equal(checkEligibility({ ...base, category: 'unknown' }, rules).eligible, false);
const sc = checkEligibility({ ...base, category: 'SC', income: 500000 }, rules);
assert.ok(sc.eligible && sc.requiredDocs.includes('caste_certificate'));
assert.ok(checkEligibility(base, rules).requiredDocs.includes('income_certificate'));

// Distance: haversine, 1 km / 3 km zones, demo home
assert.ok(schools.length >= 17 && schools.every(s => Number.isFinite(s.lat)));
const d = haversineKm(18.5289, 73.8744, 18.5195, 73.8553); // Pune Station to Shaniwar Wada
assert.ok(d > 2.2 && d < 2.35, `haversine ${d}`);
assert.equal(classify(1, rules), '1km');
assert.equal(classify(1.01, rules), '3km');
assert.equal(classify(3.01, rules), 'far');
const near = nearbySchools({ lat: 18.4975, lng: 73.935 }, schools, rules);
assert.equal(near.filter(s => s.zone === '1km').length, 4);
assert.ok(near.every((s, i) => i === 0 || near[i - 1].distanceKm <= s.distanceKm));

// Document rules: code overrules Gemini on the official not-accepted list
const doc = (document_type, extracted = {}, verdict = 'ok') => ({ document_type, extracted, verdict, checks: [] });
assert.equal(enforceRules(doc('Gas connection bill'), 'residence_proof', rules).verdict, 'reject');
assert.equal(enforceRules(doc('Electricity bill'), 'residence_proof', rules).verdict, 'ok');
assert.equal(enforceRules(doc('Income certificate', { issuing_office: 'Office of the Corporator' }), 'income_certificate', rules).verdict, 'reject');
assert.equal(enforceRules(doc('Income certificate', { issuing_office: 'Tehsildar Haveli', annual_income_inr: 72000 }), 'income_certificate', rules).verdict, 'ok');
assert.equal(enforceRules(doc('Income certificate', { issuing_office: 'Tehsildar Haveli', annual_income_inr: 100000 }), 'income_certificate', rules).verdict, 'reject');
assert.equal(enforceRules(doc('Caste certificate', { issuing_state: 'Karnataka' }), 'caste_certificate', rules).verdict, 'reject');
assert.equal(enforceRules(doc('Caste certificate', { issuing_state: 'Maharashtra' }), 'caste_certificate', rules).verdict, 'ok');
assert.equal(enforceRules(doc('Ration card', {}, 'maybe'), 'residence_proof', rules).verdict, 'fix');
assert.deepEqual(maskAadhaar({ a: ['Aadhaar 1234 5678 9012'] }), { a: ['Aadhaar XXXX XXXX 9012'] });

console.log('all tests passed');
