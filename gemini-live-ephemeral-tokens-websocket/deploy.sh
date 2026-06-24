#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

# --- load .env if present ---
if [ -f "${SCRIPT_DIR}/.env" ]; then
  set -a
  source "${SCRIPT_DIR}/.env"
  set +a
fi

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

log()  { echo -e "${GREEN}[DEPLOY]${NC} $*"; }
warn() { echo -e "${YELLOW}[WARN]${NC}  $*"; }
err()  { echo -e "${RED}[ERROR]${NC} $*" >&2; exit 1; }

SERVICE_NAME="${SERVICE_NAME:-ikigai-voice}"
REGION="${REGION:-europe-west3}"

# --- validate prerequisites ---
command -v gcloud >/dev/null 2>&1 || err "gcloud CLI not found. Install: https://cloud.google.com/sdk/docs/install"
command -v docker  >/dev/null 2>&1 || err "docker not found"

: "${GCP_PROJECT:?Set GCP_PROJECT environment variable}"
: "${GEMINI_API_KEY:?Set GEMINI_API_KEY environment variable}"
: "${SITE_PASSWORD:?Set SITE_PASSWORD environment variable}"

IMAGE="${REGION}-docker.pkg.dev/${GCP_PROJECT}/${SERVICE_NAME}/${SERVICE_NAME}"

log "Deploying ${SERVICE_NAME} to Cloud Run"

# --- ensure artifact registry repo exists ---
log "Ensuring Artifact Registry repository exists..."
gcloud artifacts repositories describe "${SERVICE_NAME}" \
  --location="${REGION}" \
  --project="${GCP_PROJECT}" >/dev/null 2>&1 || {
  warn "Creating Artifact Registry repository: ${SERVICE_NAME}"
  gcloud artifacts repositories create "${SERVICE_NAME}" \
    --repository-format=docker \
    --location="${REGION}" \
    --project="${GCP_PROJECT}"
}

# --- configure docker auth ---
log "Configuring Docker authentication..."
gcloud auth configure-docker "${REGION}-docker.pkg.dev" --quiet

# --- build & push ---
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
log "Building Docker image..."
podman build --platform linux/amd64 -t "${IMAGE}:latest" "${SCRIPT_DIR}"

log "Pushing image to Artifact Registry..."
docker push "${IMAGE}:latest"

# --- deploy to Cloud Run ---
log "Deploying to Cloud Run..."
gcloud run deploy "${SERVICE_NAME}" \
  --image="${IMAGE}:latest" \
  --region="${REGION}" \
  --project="${GCP_PROJECT}" \
  --platform=managed \
  --allow-unauthenticated \
  --set-env-vars="GEMINI_API_KEY=${GEMINI_API_KEY},SITE_PASSWORD=${SITE_PASSWORD:-},SESSION_SECRET=${SESSION_SECRET:-}" \
  --memory=512Mi \
  --cpu=1 \
  --max-instances=3 \
  --concurrency=10 \
  --timeout=300

URL=$(gcloud run services describe "${SERVICE_NAME}" \
  --region="${REGION}" \
  --project="${GCP_PROJECT}" \
  --format='value(status.url)')

log "Deployed to: ${URL}"
