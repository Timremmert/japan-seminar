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

log()  { echo -e "${GREEN}[DESTROY]${NC} $*"; }
warn() { echo -e "${YELLOW}[WARN]${NC}  $*"; }

SERVICE_NAME="${SERVICE_NAME:-gemini-voice}"
REGION="${REGION:-europe-west3}"

: "${GCP_PROJECT:?Set GCP_PROJECT environment variable}"

log "Tearing down ${SERVICE_NAME} from Cloud Run"

# --- delete cloud run service ---
log "Deleting Cloud Run service..."
gcloud run services delete "${SERVICE_NAME}" \
  --region="${REGION}" \
  --project="${GCP_PROJECT}" \
  --quiet || warn "Service may have already been deleted"

# --- delete artifact registry image ---
IMAGE_PATH="${REGION}-docker.pkg.dev/${GCP_PROJECT}/${SERVICE_NAME}/${SERVICE_NAME}"
log "Deleting container images..."
gcloud artifacts docker images delete "${IMAGE_PATH}:latest" \
  --project="${GCP_PROJECT}" \
  --delete-tags \
  --quiet 2>/dev/null || warn "No images to delete or already removed"

# --- optionally delete the repo ---
read -r -p "Delete the Artifact Registry repository '${SERVICE_NAME}'? [y/N] " response
if [[ "$response" =~ ^[Yy]$ ]]; then
  gcloud artifacts repositories delete "${SERVICE_NAME}" \
    --location="${REGION}" \
    --project="${GCP_PROJECT}" \
    --quiet
  log "Repository deleted"
else
  log "Repository kept"
fi

log "Teardown complete"
