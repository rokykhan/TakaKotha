#!/bin/sh
set -eu

CERT_DIR="/etc/letsencrypt/live/aybay"
if [ -f "${CERT_DIR}/fullchain.pem" ] && [ -f "${CERT_DIR}/privkey.pem" ]; then
    echo "[nginx] TLS certificate found; enabling HTTPS config."
    cp /etc/nginx/templates-aybay/prod.conf /etc/nginx/conf.d/default.conf
else
    echo "[nginx] No TLS certificate at ${CERT_DIR}; starting with HTTP-only config so ACME challenges can run."
    cp /etc/nginx/templates-aybay/prod.http.conf /etc/nginx/conf.d/default.conf
fi

exec nginx -g "daemon off;"
