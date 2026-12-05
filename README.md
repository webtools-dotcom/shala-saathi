# Shala Saathi

Helps parents in Maharashtra apply for RTE 25% free private-school seats without document mistakes. Marathi, Hindi, English. **AI explains, code decides**: eligibility and distance are tested JavaScript; Gemini reads documents and runs an agent chat with function calling (`check_eligibility`, `find_schools`, `list_required_documents`, `get_rule`, `request_document_photo`, `update_family`).

## Run locally

```powershell
copy .env.example .env   # then put GEMINI_API_KEY (and optionally GEMINI_MODEL) in .env
npm install
npm test
npm start                # http://localhost:8080
```

## Deploy to Cloud Run (from Google Cloud Shell)

```bash
git clone https://github.com/<you>/shala-sathi.git && cd shala-sathi
gcloud config set project <PROJECT_ID>
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
gcloud run deploy shala-saathi --source . --region asia-south1 --allow-unauthenticated \
  --set-env-vars GEMINI_API_KEY=<key>,GEMINI_MODEL=gemini-2.5-flash
```

After deploy:

```bash
URL=$(gcloud run services describe shala-saathi --region asia-south1 --format 'value(status.url)')
curl $URL/api/health                       # {"ok":true,...}
gcloud run services logs read shala-saathi --region asia-south1 --limit 50
```

Redeploy after `git pull`: run the same `gcloud run deploy` command.

Before pushing to the public repo: `git status` must not show `.env` or any demo document photos.

Disclaimer: this is a helper. The final authority is the official RTE portal student.maharashtra.gov.in.
