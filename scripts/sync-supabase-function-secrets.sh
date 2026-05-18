#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: scripts/sync-supabase-function-secrets.sh --project-ref <ref> [--env-file <path>]

Pushes server-side secrets from a local .env file to a Supabase project.
Browser-only VITE_ variables are intentionally ignored.
EOF
}

project_ref=""
env_file=".env"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --project-ref)
      project_ref="${2:-}"
      shift 2
      ;;
    --env-file)
      env_file="${2:-}"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown argument: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if [[ -z "$project_ref" ]]; then
  echo "Missing required argument: --project-ref" >&2
  usage >&2
  exit 1
fi

if [[ ! -f "$env_file" ]]; then
  echo "Env file not found: $env_file" >&2
  exit 1
fi

if ! command -v supabase >/dev/null 2>&1; then
  echo "Supabase CLI is not installed or not on PATH." >&2
  exit 1
fi

tmp_file="$(mktemp)"
trap 'rm -f "$tmp_file"' EXIT

while IFS= read -r line || [[ -n "$line" ]]; do
  case "$line" in
    ""|\#*)
      continue
      ;;
  esac

  key="${line%%=*}"
  value="${line#*=}"

  case "$key" in
    SUPABASE_URL|SUPABASE_ANON_KEY|SUPABASE_SERVICE_ROLE_KEY|RESEND_API_KEY|FROM_EMAIL|FROM_NAME|EMAIL_FROM|OUTBOUND_COMMUNICATION_ENABLED|CRON_SECRET|DISPATCH_AUTH_TOKEN|APP_ENV|DISABLE_OUTBOUND_DURING_SIMULATION|R2_ACCOUNT_ID|R2_BUCKET|R2_ACCESS_KEY_ID|R2_SECRET_ACCESS_KEY|R2_S3_ENDPOINT|TWILIO_ACCOUNT_SID|TWILIO_AUTH_TOKEN|TWILIO_PHONE_NUMBER|WHATSAPP_ACCESS_TOKEN|WHATSAPP_PHONE_NUMBER_ID|WHATSAPP_API_VERSION|WHATSAPP_DEFAULT_LANGUAGE_CODE|LOGO_URL)
      if [[ -n "$value" ]]; then
        printf '%s=%s\n' "$key" "$value" >> "$tmp_file"
      fi
      ;;
  esac
done < "$env_file"

if [[ ! -s "$tmp_file" ]]; then
  echo "No populated Supabase secrets found in $env_file." >&2
  exit 1
fi

supabase secrets set --project-ref "$project_ref" --env-file "$tmp_file" --yes
