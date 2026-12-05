export const CASTES = ['SC', 'ST', 'VJ-A', 'NT-B', 'NT-C', 'NT-D', 'OBC', 'SBC'];
const SPECIAL_DOCS = { disability: 'disability_certificate', hiv: 'hiv_certificate', orphan: 'orphan_proof', covid: 'covid_proof' };
export const CATEGORIES = ['weaker_section', ...CASTES, ...Object.keys(SPECIAL_DOCS)];

export function ageOn(dob, cutoffDate) {
  const [by, bm, bd] = dob.split('-').map(Number);
  const [cy, cm, cd] = cutoffDate.split('-').map(Number);
  return cy - by - (cm < bm || (cm === bm && cd < bd) ? 1 : 0);
}

const fmtDate = iso => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function checkEligibility({ dob, entryClass, category, income }, rules) {
  const checks = [];
  const { cutoff_date, entry_classes, verified } = rules.age;
  const cls = entry_classes.find(c => c.class.startsWith(String(entryClass).startsWith('Nursery') ? 'Nursery' : entryClass));
  const age = ageOn(dob, cutoff_date);
  checks.push(cls
    ? { rule: 'age', pass: age >= cls.min_years && age < cls.max_years,
        vars: { age, min: cls.min_years, max: cls.max_years }, detail: `Child will be ${age} years on ${fmtDate(cutoff_date)} (needs ${cls.min_years} to under ${cls.max_years})${verified ? '' : '; please confirm the exact birth-date window on the portal'}` }
    : { rule: 'age', pass: false, detail: `Unknown entry class "${entryClass}" (use Nursery or Class 1)` });

  const docs = ['birth_proof', 'aadhaar', 'residence_proof'];
  if (category === 'weaker_section') {
    const limit = rules.eligibility.categories.weaker_section.income_limit_inr;
    const n = Number(income);
    checks.push({ rule: 'income', pass: Number.isFinite(n) && n >= 0 && n < limit, vars: { income: n, limit }, detail: `Annual income ₹${n} must be below ₹${limit}` });
    docs.push('income_certificate');
  } else if (CASTES.includes(category)) {
    checks.push({ rule: 'category', pass: true, detail: `${category}: no income limit, caste certificate needed` });
    docs.push('caste_certificate');
  } else if (SPECIAL_DOCS[category]) {
    checks.push({ rule: 'category', pass: true, detail: `${category}: no income limit, certificate needed` });
    docs.push(SPECIAL_DOCS[category]);
  } else {
    checks.push({ rule: 'category', pass: false, detail: `Unknown category "${category}"` });
  }
  return { eligible: checks.every(c => c.pass), checks, requiredDocs: docs };
}
