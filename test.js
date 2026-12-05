import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { rules, schools } from './lib/rules.js';
import { ageOn, checkEligibility } from './lib/eligibility.js';

const base = { dob: '2020-08-14', entryClass: 'Class 1', category: 'weaker_section', income: 72000 };
assert.equal(ageOn('2020-08-14', '2026-12-31'), 6);
assert.equal(ageOn('2020-12-31', '2026-12-31'), 6);
assert.equal(ageOn('2021-01-01', '2026-12-31'), 5);
assert.equal(checkEligibility(base, rules).eligible, true);
assert.equal(checkEligibility({ ...base, entryClass: 'Nursery' }, rules).checks[0].pass, false);
assert.equal(checkEligibility({ ...base, income: 99999 }, rules).eligible, true);
assert.equal(checkEligibility({ ...base, income: 100000 }, rules).eligible, false);
const sc = checkEligibility({ ...base, category: 'SC', income: 500000 }, rules);
assert.ok(sc.eligible && sc.requiredDocs.includes('caste_certificate'));
assert.ok(checkEligibility(base, rules).requiredDocs.includes('income_certificate'));
assert.ok(schools.length >= 17 && schools.every(s => Number.isFinite(s.lat)));

if (existsSync('./lib/distance.js')) {
  const { haversineKm, nearbySchools } = await import('./lib/distance.js');
  const d = haversineKm(18.5289, 73.8744, 18.5195, 73.8553);
  assert.ok(d > 2.2 && d < 2.35, `haversine ${d}`);
  assert.equal(nearbySchools({ lat: 18.4975, lng: 73.935 }, schools, rules).filter(s => s.zone === '1km').length, 4);
} else console.log('skip: lib/distance.js not built yet (P2)');

console.log('all tests passed');
