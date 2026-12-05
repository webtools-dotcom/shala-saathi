import { Router } from 'express';
import { rules } from '../lib/rules.js';
import { checkEligibility } from '../lib/eligibility.js';

const router = Router();
router.post('/eligibility', (req, res) => {
  const { dob, entryClass, category, income } = req.body || {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob || '') || isNaN(Date.parse(dob))) return res.status(400).json({ error: 'Invalid date of birth' });
  if (category === 'weaker_section' && !(Number(income) >= 0)) return res.status(400).json({ error: 'Income must be a non-negative number' });
  res.json(checkEligibility({ dob, entryClass, category, income }, rules));
});
export default router;
