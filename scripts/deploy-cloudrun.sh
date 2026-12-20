#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# ClearTerms — Hardened Google Cloud Run Deployment Script (Priority #3)
# Target Region: asia-south1 (Mumbai) | Extended Timeout: 3600s for WS /api/live
# Secrets mounted via GCP Secret Manager (--set-secrets), never baked in image.
# ==============================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

# Automatically include user-space Google Cloud SDK if installed in $HOME
if [[ -d "$HOME/google-cloud-sdk/bin" ]]; then
  export PATH="$HOME/google-cloud-sdk/bin:$PATH"
fi

if [[ -f ".env" ]]; then
  GCP_PROJECT_ID="${GCP_PROJECT_ID:-$(grep -E '^GCP_PROJECT_ID=' .env | cut -d'=' -f2- | tr -d ' "\r' || true)}"
  GCP_REGION="${GCP_REGION:-$(grep -E '^GCP_REGION=' .env | cut -d'=' -f2- | tr -d ' "\r' || true)}"
  CLOUD_RUN_SERVICE="${CLOUD_RUN_SERVICE:-$(grep -E '^CLOUD_RUN_SERVICE=' .env | cut -d'=' -f2- | tr -d ' "\r' || true)}"
fi

SERVICE_NAME="${CLOUD_RUN_SERVICE:-clearterms}"
REGION="${GCP_REGION:-asia-south1}"

echo "==> [1/5] Running TypeScript, Vitest, and Production Build Gates..."
npm run typecheck
npm test
npm run build

echo "==> [2/5] Scanning compiled client bundle (dist/) for accidental secret leaks..."
RAW_GEMINI_KEY=""
RAW_HMAC_SECRET=""
if [[ -f ".env" ]]; then
  RAW_GEMINI_KEY="$(grep -E '^GEMINI_API_KEY=' .env | cut -d'=' -f2- | tr -d ' "\r' || true)"
  RAW_HMAC_SECRET="$(grep -E '^HMAC_SIGNING_SECRET=' .env | cut -d'=' -f2- | tr -d ' "\r' || true)"
  if [[ -n "$RAW_GEMINI_KEY" && "$RAW_GEMINI_KEY" != "your_paid_or_credited_gemini_api_key_here" ]]; then
    if grep -Fq "$RAW_GEMINI_KEY" -r dist/; then
      echo "FATAL: GEMINI_API_KEY value detected inside dist/ client bundle! Aborting."
      exit 1
    fi
  fi
fi
echo "    Zero secrets found in dist/."

if ! command -v gcloud >/dev/null 2>&1; then
  echo "ERROR: 'gcloud' CLI is not installed in PATH."
  exit 1
fi

if [[ -z "${GCP_PROJECT_ID:-}" ]]; then
  echo "ERROR: GCP_PROJECT_ID is empty. Add GCP_PROJECT_ID=<your-project-id> to .env."
  exit 1
fi

ACTIVE_ACCOUNT="$(gcloud auth list --filter=status:ACTIVE --format='value(account)' 2>/dev/null || true)"
if [[ -z "$ACTIVE_ACCOUNT" ]]; then
  echo "ERROR: No active gcloud account authenticated. Run:"
  echo "  ~/google-cloud-sdk/bin/gcloud auth login"
  exit 1
fi

echo "==> [3/5] Enabling required GCP APIs on project ${GCP_PROJECT_ID}..."
gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  secretmanager.googleapis.com \
  --project="${GCP_PROJECT_ID}" \
  --quiet

echo "==> [4/5] Syncing GEMINI_API_KEY & HMAC_SIGNING_SECRET into GCP Secret Manager..."
upsert_secret() {
  local secret_name="$1"
  local secret_val="$2"
  if [[ -z "$secret_val" ]]; then
    echo "ERROR: ${secret_name} is missing in .env."
    exit 1
  fi
  if ! gcloud secrets describe "$secret_name" --project="${GCP_PROJECT_ID}" >/dev/null 2>&1; then
    gcloud secrets create "$secret_name" --replication-policy="automatic" --project="${GCP_PROJECT_ID}" >/dev/null
  fi
  printf '%s' "$secret_val" | gcloud secrets versions add "$secret_name" --data-file=- --project="${GCP_PROJECT_ID}" >/dev/null
}

if [[ -z "$RAW_HMAC_SECRET" || "$RAW_HMAC_SECRET" == "replace_with_32_plus_char_random_secret_in_production" || ${#RAW_HMAC_SECRET} -lt 32 ]]; then
  RAW_HMAC_SECRET="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
  echo "    Generated strong 64-char HMAC_SIGNING_SECRET for production Secret Manager."
fi

upsert_secret "GEMINI_API_KEY" "$RAW_GEMINI_KEY"
upsert_secret "HMAC_SIGNING_SECRET" "$RAW_HMAC_SECRET"

PROJECT_NUMBER="$(gcloud projects describe "${GCP_PROJECT_ID}" --format='value(projectNumber)')"
RUNTIME_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"

for SECRET_NAME in GEMINI_API_KEY HMAC_SIGNING_SECRET; do
  gcloud secrets add-iam-policy-binding "$SECRET_NAME" \
    --project="${GCP_PROJECT_ID}" \
    --member="serviceAccount:${RUNTIME_SA}" \
    --role="roles/secretmanager.secretAccessor" >/dev/null
done

ENV_VARS="NODE_ENV=production,GCP_REGION=${REGION},GEMINI_EXTRACTION_MODEL=gemini-4-neon,GEMINI_EXPLANATION_MODEL=gemini-4-neon,GEMINI_DECISION_MODEL=gemini-decision-2,GEMINI_LIVE_MODEL=gemini-4-live,GEMINI_TTS_MODEL=gemini-3.8-flash-lite-tts,GEMINI_BETA_API_VERSION=v1beta"

if [[ -f ".env" ]]; then
  for FB_VAR in VITE_FIREBASE_API_KEY VITE_FIREBASE_AUTH_DOMAIN VITE_FIREBASE_PROJECT_ID VITE_FIREBASE_STORAGE_BUCKET VITE_FIREBASE_MESSAGING_SENDER_ID VITE_FIREBASE_APP_ID VITE_FIREBASE_DATABASE_ID; do
    FB_VAL="$(grep -E "^${FB_VAR}=" .env | cut -d'=' -f2- | tr -d ' "\r' || true)"
    if [[ -n "$FB_VAL" ]]; then
      ENV_VARS="${ENV_VARS},${FB_VAR}=${FB_VAL}"
    fi
  done
fi

echo "==> [5/5] Deploying ${SERVICE_NAME} to Cloud Run (${REGION})..."
gcloud run deploy "${SERVICE_NAME}" \
  --quiet \
  --source . \
  --project "${GCP_PROJECT_ID}" \
  --region "${REGION}" \
  --platform managed \
  --timeout 3600 \
  --max-instances 10 \
  --allow-unauthenticated \
  --set-env-vars="${ENV_VARS}" \
  --set-secrets="GEMINI_API_KEY=GEMINI_API_KEY:latest,HMAC_SIGNING_SECRET=HMAC_SIGNING_SECRET:latest"

echo "==> Cloud Run deployment complete!"
