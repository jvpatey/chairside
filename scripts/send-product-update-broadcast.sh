#!/usr/bin/env bash
# Create (and optionally send) a Pingram email broadcast for the Chairside product update.
#
# Default: creates a DRAFT only — nothing is delivered until you pass --send.
#
# Usage:
#   export PINGRAM_API_KEY='pingram_sk_...'
#   ./scripts/send-product-update-broadcast.sh --audience clinic scripts/data/clinic-emails.txt
#   ./scripts/send-product-update-broadcast.sh --audience professional scripts/data/professional-emails.txt
#
# Preview to yourself (still requires --send to deliver that one address):
#   ./scripts/send-product-update-broadcast.sh --audience clinic --to-me you@example.com --send
#
# Full send (after reviewing the draft / test):
#   ./scripts/send-product-update-broadcast.sh --audience clinic scripts/data/clinic-emails.txt --send
#
# Canada region by default (matches production). Override with PINGRAM_API_URL if needed.

set -euo pipefail

API_BASE="${PINGRAM_API_URL:-https://api.ca.pingram.io}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

FROM_NAME="${PRODUCT_UPDATE_FROM_NAME:-Jeffrey Patey}"
FROM_ADDRESS="${PRODUCT_UPDATE_FROM_ADDRESS:-jeffrey@chairsidedental.app}"
REPLY_TO="${PRODUCT_UPDATE_REPLY_TO:-jeffreyvpatey@gmail.com}"
TYPE_ID="product_updates"

AUDIENCE=""
EMAIL_FILE=""
TO_ME=""
DO_SEND=0

usage() {
  cat <<'EOF'
Usage:
  ./scripts/send-product-update-broadcast.sh --audience clinic|professional [email-list.txt] [--to-me you@email.com] [--send]

  --audience   Required. clinic or professional (picks subject + HTML template).
  email-list   One email per line (required unless --to-me is set).
  --to-me      Override audience to a single address (for preview in your inbox).
  --send       Deliver the broadcast. Without this flag, only a Pingram draft is created.

Env:
  PINGRAM_API_KEY              Required
  PINGRAM_API_URL              Default https://api.ca.pingram.io
  PRODUCT_UPDATE_FROM_NAME      Default Jeffrey Patey
  PRODUCT_UPDATE_FROM_ADDRESS   Default jeffrey@chairsidedental.app
  PRODUCT_UPDATE_REPLY_TO       Default jeffreyvpatey@gmail.com
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --audience)
      AUDIENCE="${2:-}"
      shift 2
      ;;
    --to-me)
      TO_ME="${2:-}"
      shift 2
      ;;
    --send)
      DO_SEND=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    -*)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
    *)
      if [[ -n "$EMAIL_FILE" ]]; then
        echo "Unexpected argument: $1" >&2
        usage >&2
        exit 1
      fi
      EMAIL_FILE="$1"
      shift
      ;;
  esac
done

if [[ -z "${PINGRAM_API_KEY:-}" ]]; then
  echo "Error: export PINGRAM_API_KEY='pingram_sk_...'" >&2
  exit 1
fi

if [[ "$AUDIENCE" != "clinic" && "$AUDIENCE" != "professional" ]]; then
  echo "Error: --audience must be clinic or professional" >&2
  usage >&2
  exit 1
fi

if [[ -z "$TO_ME" && -z "$EMAIL_FILE" ]]; then
  echo "Error: provide an email list file and/or --to-me" >&2
  usage >&2
  exit 1
fi

if [[ "$AUDIENCE" == "clinic" ]]; then
  SUBJECT='Chairside, simplified — cover by text'
  HTML_FILE="${ROOT_DIR}/scripts/email/product-update-clinic.html"
  BROADCAST_NAME="Product update — clinics"
else
  SUBJECT='Fill-ins are easier by text now'
  HTML_FILE="${ROOT_DIR}/scripts/email/product-update-professional.html"
  BROADCAST_NAME="Product update — professionals"
fi

if [[ ! -f "$HTML_FILE" ]]; then
  echo "Error: missing template ${HTML_FILE}" >&2
  exit 1
fi

TMP_EMAILS="$(mktemp)"
cleanup() { rm -f "$TMP_EMAILS"; }
trap cleanup EXIT

if [[ -n "$TO_ME" ]]; then
  echo "$TO_ME" | tr '[:upper:]' '[:lower:]' | sed 's/^[[:space:]]*//;s/[[:space:]]*$//' >"$TMP_EMAILS"
  BROADCAST_NAME="${BROADCAST_NAME} (test → ${TO_ME})"
elif [[ -f "$EMAIL_FILE" ]]; then
  # One email per line; strip blanks, comments, and duplicates (case-insensitive).
  awk '
    {
      gsub(/\r/, "")
      gsub(/^[[:space:]]+|[[:space:]]+$/, "")
      if ($0 == "" || $0 ~ /^#/) next
      lower = tolower($0)
      if (!(lower in seen)) {
        seen[lower] = 1
        print lower
      }
    }
  ' "$EMAIL_FILE" >"$TMP_EMAILS"
else
  echo "Error: email list not found: ${EMAIL_FILE}" >&2
  exit 1
fi

COUNT="$(wc -l <"$TMP_EMAILS" | tr -d ' ')"
if [[ "$COUNT" -lt 1 ]]; then
  echo "Error: no email addresses in audience" >&2
  exit 1
fi

EMAILS_JSON="$(jq -R -s 'split("\n") | map(select(length > 0))' <"$TMP_EMAILS")"
# Templates use a relative wordmark for local preview; emails need the hosted absolute URL.
WORDMARK_URL="${PRODUCT_UPDATE_WORDMARK_URL:-https://chairsidedental.app/email-wordmark.png}"
HTML_BODY="$(
  sed "s|../../apps/mobile/public/email-wordmark.png|${WORDMARK_URL}|g" "$HTML_FILE"
)"

PAYLOAD="$(jq -n \
  --arg name "$BROADCAST_NAME" \
  --arg type "$TYPE_ID" \
  --arg fromName "$FROM_NAME" \
  --arg fromAddress "$FROM_ADDRESS" \
  --arg replyTo "$REPLY_TO" \
  --arg subject "$SUBJECT" \
  --arg html "$HTML_BODY" \
  --argjson emails "$EMAILS_JSON" \
  '{
    name: $name,
    type: $type,
    channel: "email",
    audience: { emails: $emails },
    fromName: $fromName,
    fromAddress: $fromAddress,
    replyToAddress: $replyTo,
    subject: $subject,
    html: $html
  }')"

case "${API_BASE%/}" in
  https://api.ca.pingram.io) DASHBOARD="https://app.ca.pingram.io" ;;
  https://api.eu.pingram.io) DASHBOARD="https://app.eu.pingram.io" ;;
  *) DASHBOARD="https://app.pingram.io" ;;
esac

echo "Using ${API_BASE}"
echo "Audience: ${AUDIENCE} (${COUNT} address(es))"
echo "From: ${FROM_NAME} <${FROM_ADDRESS}>"
echo "Reply-To: ${REPLY_TO}"
echo "Subject: ${SUBJECT}"
if [[ "$DO_SEND" -eq 0 ]]; then
  echo "Mode: DRAFT only (pass --send to deliver)"
else
  echo "Mode: CREATE + SEND"
fi
echo ""

CREATE_RESP="$(curl -sS -w "\n%{http_code}" -X POST "${API_BASE%/}/broadcasts" \
  -H "Authorization: Bearer ${PINGRAM_API_KEY}" \
  -H "Content-Type: application/json" \
  -d "$PAYLOAD")"
CREATE_BODY="$(echo "$CREATE_RESP" | sed '$d')"
CREATE_CODE="$(echo "$CREATE_RESP" | tail -n1)"

echo "$CREATE_BODY" | jq . 2>/dev/null || echo "$CREATE_BODY"
echo "HTTP ${CREATE_CODE}"

if [[ "$CREATE_CODE" != "200" && "$CREATE_CODE" != "201" ]]; then
  echo "Failed to create broadcast draft" >&2
  exit 1
fi

BROADCAST_ID="$(echo "$CREATE_BODY" | jq -r '.broadcastId // .id // empty')"
if [[ -z "$BROADCAST_ID" || "$BROADCAST_ID" == "null" ]]; then
  echo "Error: response missing broadcastId" >&2
  exit 1
fi

echo ""
echo "Draft broadcastId: ${BROADCAST_ID}"
echo "Review in dashboard: ${DASHBOARD}"

if [[ "$DO_SEND" -eq 0 ]]; then
  echo ""
  echo "Not sent. To deliver this draft:"
  echo "  curl -X POST \"${API_BASE%/}/broadcasts/${BROADCAST_ID}/send\" \\"
  echo "    -H \"Authorization: Bearer \$PINGRAM_API_KEY\""
  echo "Or re-run this script with the same audience flags plus --send (creates a new draft)."
  exit 0
fi

echo ""
echo "Sending broadcast ${BROADCAST_ID}..."
SEND_RESP="$(curl -sS -w "\n%{http_code}" -X POST "${API_BASE%/}/broadcasts/${BROADCAST_ID}/send" \
  -H "Authorization: Bearer ${PINGRAM_API_KEY}" \
  -H "Content-Type: application/json")"
SEND_BODY="$(echo "$SEND_RESP" | sed '$d')"
SEND_CODE="$(echo "$SEND_RESP" | tail -n1)"

echo "$SEND_BODY" | jq . 2>/dev/null || echo "$SEND_BODY"
echo "HTTP ${SEND_CODE}"

if [[ "$SEND_CODE" != "200" && "$SEND_CODE" != "201" && "$SEND_CODE" != "202" ]]; then
  echo "Failed to send broadcast" >&2
  exit 1
fi

echo ""
echo "Send started. Check Logs / Broadcasts at ${DASHBOARD}"
