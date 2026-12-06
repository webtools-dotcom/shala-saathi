# Shala Saathi · शाळा साथी

**An AI helper that gets parents' RTE 25% school admission documents right before they apply.**

🔗 **Live app:** https://shala-saathi.vercel.app

🏆 **Top 10 out of 180 teams** at *Build with Gemini: Pune Metro Edition* (GDG Pune, 5 Dec 2026), and the only first-year team among the finalists. Built in a day, partly on the Pune Metro. Theme: Civic and Community Tools.

---

## The problem

Under the RTE Act, 25% of seats in private schools are free for children from weaker and disadvantaged families. In Maharashtra, **2,89,286** applications were filed, **1,05,811** children were selected in the lottery, and only **96,893** were admitted.

Families lose seats they already won because of avoidable document mistakes found at verification:

- a **gas bill** used as residence proof (not accepted)
- an income certificate from a **corporator** instead of the **Tehsildar**
- a caste certificate from **another state**
- the child's name spelled **"Arav" on one document and "Aarav" on another**
- a home pin placed at the wrong spot, which changes which schools fall within 1 km / 3 km

Parents are often first-time smartphone users who read Marathi or Hindi, not English. Today their only help is paid cyber-café agents.

## What Shala Saathi does

| | Feature | How |
|---|---|---|
| 🗣️ | **Talk to Saathi**: a voice/text agent in Marathi, Hindi, English | Gemini **function calling** with our own tools: `check_eligibility`, `find_schools`, `list_required_documents`, `get_rule`, `request_document_photo`, `update_family` |
| ✅ | **Eligibility check** (age on cut-off date, income limit, category) | Plain tested JavaScript, not AI |
| 📄 | **Document photo check**: green / yellow / red verdict + what to do + which office | Gemini vision with **structured JSON output**, checked against the official 2026 RTE document rules (`rules.json`) |
| 🔁 | **Cross-document check**: name, DOB and address mismatches | Gemini compares extracted fields across all documents |
| 🗺️ | **School map**: home pin, 1 km and 3 km circles, schools sorted by distance | Leaflet + OpenStreetMap, haversine distance in code |
| 📋 | **Summary**: what's ready, what to fix | |

### Our principle: **AI explains, code decides**

Eligibility, distances and the hard rejection rules (gas bill, corporator certificate, income ≥ ₹1 lakh, out-of-state certificate) run in deterministic, tested code. Gemini reads, extracts and explains in the parent's language, but it cannot overrule the rules.

### Privacy

- Photos are processed in memory and **never stored**.
- Aadhaar numbers are **masked** to the last 4 digits on the server.
- No login, no database.

## Demo results (mock documents)

| Document | Verdict |
|---|---|
| Ration card with correct address | ✅ OK |
| Income certificate from Tehsildar, ₹72,000 | ✅ OK |
| Birth certificate with "Arav" instead of "Aarav" | ⚠️ Fix |
| Gas bill as residence proof | ❌ Reject: use electricity bill / ration card |
| Corporator letter | ❌ Reject |
| Caste certificate from Karnataka | ❌ Reject: needs Maharashtra certificate |

## Tech stack

- **Gemini 3.5 Flash** via `@google/genai` (function calling, vision, structured output)
- **Node.js 20 + Express**, vanilla HTML/CSS/JS (no build step)
- **Leaflet** + OpenStreetMap
- Hosted on **Vercel** (`api/index.js` wraps the Express app). It ran on **Google Cloud Run** during the hackathon.

```
server.js            Express app, static files + API
api/index.js         Vercel entry point (exports the Express app)
routes/chat.js       Gemini agent with function calling
routes/documents.js  document check + cross-check (Gemini vision, JSON schema)
routes/eligibility.js, routes/schools.js
lib/eligibility.js   eligibility rules (code decides)
lib/distance.js      haversine + 1 km / 3 km zones
lib/documentRules.js hard document rejections + Aadhaar masking (code overrules AI)
rules.json           official Maharashtra RTE 2026 rules
schools.csv          RTE schools around Hadapsar, Pune
public/              mobile-first UI, i18n (mr / hi / en)
test.js              node assert tests (eligibility, distance, document rules)
```

## Run locally

```powershell
copy .env.example .env   # set GEMINI_API_KEY (Google AI Studio key)
npm install
npm test
npm start                # http://localhost:8080
```

## Deploy

**Vercel:** import the repo, add `GEMINI_API_KEY` (and optionally `GEMINI_MODEL`) as environment variables, deploy. `vercel.json` routes `/api/*` to the Express app.

**Google Cloud Run** (from Cloud Shell):

```bash
git clone https://github.com/webtools-dotcom/shala-saathi.git && cd shala-saathi
gcloud run deploy shala-saathi --source . --region asia-south1 --allow-unauthenticated \
  --set-env-vars GEMINI_API_KEY=<key>,GEMINI_MODEL=gemini-3.5-flash
# add GOOGLE_GENAI_USE_VERTEXAI=true if the key is a Vertex AI express key
```

## Sources

- Official RTE portal: student.maharashtra.gov.in (required documents 2026, FAQ, application statistics)
- *Manas Sandip Sathe v. State of Maharashtra* (Bombay HC, 2026): an application from Wagholi, Pune was rejected over invalid residence proof and an address mismatch.

## Team

First-year students who built this in one day:

Nishant Borse · Gargi · Gunjan Kolhe · Tanvi · Kartik Ingwale

> This is a helper. The final authority is the official RTE portal, student.maharashtra.gov.in.
