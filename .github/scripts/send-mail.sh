#!/usr/bin/env bash
# Sends .cache/summary.txt over SMTP with curl. Secrets come from the environment:
# SMTP_HOST, SMTP_USER, SMTP_PASSWORD, MAIL_FROM, MAIL_TO (several addresses separated by commas).
# SUBJECT is the subject line. SMTP_PORT defaults to 465. For tests, SMTP_URL replaces the server
# address and SMTP_CURL_OPTS adds curl options (such as --cacert for a test certificate).
# With no SMTP settings it says so and exits cleanly, so a
# missing secret never hides the real result of the run.
set -euo pipefail

body="${SUMMARY_FILE:-.cache/summary.txt}"
if [ -z "${SMTP_HOST:-}" ] || [ -z "${MAIL_TO:-}" ]; then
  echo "::notice::Email is not set up (SMTP_HOST or MAIL_TO is empty). Skipping."
  exit 0
fi

message="$(mktemp)"
trap 'rm -f "$message"' EXIT
{
  printf 'From: %s\r\nTo: %s\r\nSubject: %s\r\n' "$MAIL_FROM" "$MAIL_TO" "${SUBJECT:-The Extra Point}"
  printf 'Content-Type: text/plain; charset=utf-8\r\n\r\n'
  cat "$body"
} >"$message"

recipients=()
IFS=',' read -r -a addresses <<<"$MAIL_TO"
for address in "${addresses[@]}"; do
  recipients+=(--mail-rcpt "$(echo "$address" | xargs)")
done

# SMTP_CURL_OPTS is split into words on purpose.
# shellcheck disable=SC2086
if ! curl --fail --silent --show-error --ssl-reqd ${SMTP_CURL_OPTS:-} \
  --url "${SMTP_URL:-smtps://${SMTP_HOST}:${SMTP_PORT:-465}}" \
  --user "${SMTP_USER:-}:${SMTP_PASSWORD:-}" \
  --mail-from "$MAIL_FROM" "${recipients[@]}" \
  --upload-file "$message"; then
  echo "::error::The email could not be sent. Check the SMTP secrets (SMTP_HOST, SMTP_USER, SMTP_PASSWORD, MAIL_FROM, MAIL_TO)."
  exit 1
fi
echo "Email sent."
