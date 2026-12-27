#!/bin/sh
# Only the dedicated MySQL server gets the private server key.
set -eu
umask 077
server=/server
public=/public
for path in "$server" "$public"; do
  [ -d "$path" ] || { echo "Demo TLS volumes unavailable" >&2; exit 1; }
done
# Never silently rotate an existing trust root or repair partial volumes.
if [ -e "$server/ca.pem" ] || [ -e "$server/server-cert.pem" ] || [ -e "$server/server-key.pem" ] || [ -e "$public/ca.pem" ]; then
  for path in "$server/ca.pem" "$server/server-cert.pem" "$server/server-key.pem" "$public/ca.pem"; do
    [ -f "$path" ] || { echo "Incomplete demo TLS volumes; stop and recreate only those volumes intentionally." >&2; exit 1; }
  done
  cmp -s "$server/ca.pem" "$public/ca.pem"
  openssl verify -CAfile "$public/ca.pem" -verify_hostname mysql -purpose sslserver "$server/server-cert.pem"
  openssl x509 -checkend 86400 -noout -in "$server/server-cert.pem"
  cert_public=$(openssl x509 -in "$server/server-cert.pem" -pubkey -noout | openssl dgst -sha256)
  key_public=$(openssl pkey -in "$server/server-key.pem" -pubout | openssl dgst -sha256)
  [ "$cert_public" = "$key_public" ] || { echo "Demo MySQL TLS key does not match certificate" >&2; exit 1; }
  exit 0
fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT HUP INT TERM
openssl req -x509 -newkey rsa:3072 -nodes -days 365 -sha256 \
  -subj "/CN=MediSync local demo CA" \
  -addext "basicConstraints=critical,CA:TRUE" \
  -addext "keyUsage=critical,keyCertSign,cRLSign" \
  -keyout "$work/ca-key.pem" -out "$work/ca.pem"
openssl req -new -newkey rsa:2048 -nodes -sha256 \
  -subj "/CN=mysql" -keyout "$work/server-key.pem" -out "$work/server.csr"
cat > "$work/extensions.cnf" <<'EXT'
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=DNS:mysql
EXT
openssl x509 -req -in "$work/server.csr" -CA "$work/ca.pem" \
  -CAkey "$work/ca-key.pem" -CAcreateserial -days 365 -sha256 \
  -extfile "$work/extensions.cnf" -out "$work/server-cert.pem"
openssl verify -CAfile "$work/ca.pem" -verify_hostname mysql -purpose sslserver "$work/server-cert.pem"
# CA private key exists only in short-lived temporary directory.
cp "$work/server-key.pem" "$server/server-key.pem"
cp "$work/server-cert.pem" "$server/server-cert.pem"
cp "$work/ca.pem" "$server/ca.pem"
cp "$work/ca.pem" "$public/ca.pem"
chmod 0600 "$server/server-key.pem"
chmod 0644 "$server/server-cert.pem" "$server/ca.pem" "$public/ca.pem"
echo "Generated isolated demo TLS trust material"
