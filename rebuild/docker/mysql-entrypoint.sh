#!/bin/sh
set -eu
tls=/run/medisync-server-tls
for name in ca.pem server-cert.pem server-key.pem; do
  [ -f "$tls/$name" ] || { echo "Missing demo MySQL TLS material" >&2; exit 1; }
done
# The official MySQL entrypoint drops privileges to its mysql account.
chown mysql:mysql "$tls/ca.pem" "$tls/server-cert.pem" "$tls/server-key.pem"
chmod 0644 "$tls/ca.pem" "$tls/server-cert.pem"
chmod 0600 "$tls/server-key.pem"
exec /usr/local/bin/docker-entrypoint.sh "$@"
