#!/bin/sh
set -eu

if [ -z "${TURN_SHARED_SECRET:-}" ]; then
  echo "ERROR: TURN_SHARED_SECRET is not set." >&2
  exit 1
fi

case "$TURN_SHARED_SECRET" in
  replace-with-*|changeme*|*example*)
    echo "ERROR: Replace the placeholder TURN_SHARED_SECRET before starting coturn." >&2
    exit 1
    ;;
esac

if [ "${#TURN_SHARED_SECRET}" -lt 32 ]; then
  echo "ERROR: TURN_SHARED_SECRET must be at least 32 characters long." >&2
  exit 1
fi

if [ -z "${TURN_REALM:-}" ] || [ "$TURN_REALM" = "turn.your-domain.example" ]; then
  echo "ERROR: Set TURN_REALM to your real DNS hostname." >&2
  exit 1
fi

set -- \
  -c /etc/coturn/turnserver.conf \
  --realm="$TURN_REALM" \
  --static-auth-secret="$TURN_SHARED_SECRET" \
  --listening-port="${TURN_LISTENING_PORT:-3478}" \
  --tls-listening-port="${TURN_TLS_PORT:-5349}" \
  --min-port="${TURN_MIN_PORT:-49152}" \
  --max-port="${TURN_MAX_PORT:-65535}" \
  --prometheus \
  --prometheus-address=127.0.0.1 \
  --prometheus-port="${TURN_METRICS_PORT:-9641}"

if [ -n "${TURN_EXTERNAL_IP:-}" ]; then
  set -- "$@" --external-ip="$TURN_EXTERNAL_IP"
fi

CERT_FILE="/etc/coturn/certs/fullchain.pem"
KEY_FILE="/etc/coturn/certs/privkey.pem"
if [ -r "$CERT_FILE" ] && [ -r "$KEY_FILE" ]; then
  set -- "$@" --cert="$CERT_FILE" --pkey="$KEY_FILE"
  if [ -n "${TURN_ALT_TLS_PORT:-}" ]; then
    set -- "$@" --alt-tls-listening-port="$TURN_ALT_TLS_PORT"
  fi
else
  echo "WARN: TLS cert/key not found in /etc/coturn/certs; starting without turns: TLS listeners." >&2
fi

exec turnserver "$@"
