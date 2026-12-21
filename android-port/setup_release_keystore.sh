#!/usr/bin/env bash
set -euo pipefail

# Creates an external release keystore (RSA-4096, 25 years) outside the git repo.
# Never overwrites an existing keystore to preserve Android update signature continuity.

KEYS_DIR="${1:-/root/.piligrim-keys}"
KEYSTORE_FILE="$KEYS_DIR/piligrim-release.jks"
PROPS_FILE="$KEYS_DIR/keystore.properties"
KEY_ALIAS="${PILIGRIM_KEY_ALIAS:-piligrim}"
DNAME="${PILIGRIM_KEY_DNAME:-CN=Piligrim, O=Piligrim, L=Moscow, C=RU}"

umask 077
mkdir -p "$KEYS_DIR"
chmod 700 "$KEYS_DIR"

if [ -f "$KEYSTORE_FILE" ]; then
  echo "INFO: Existing keystore found at $KEYSTORE_FILE (not overwritten)."
  if [ -f "$PROPS_FILE" ]; then
    chmod 600 "$PROPS_FILE"
    echo "INFO: Existing properties file found at $PROPS_FILE."
  else
    echo "WARN: $PROPS_FILE missing! Create it manually with storeFile/storePassword/keyAlias/keyPassword."
    exit 1
  fi
  echo "=== PUBLIC CERT FINGERPRINT ==="
  STOREPASS="$(grep '^storePassword=' "$PROPS_FILE" | cut -d= -f2-)"
  keytool -list -v -keystore "$KEYSTORE_FILE" -alias "$KEY_ALIAS" -storepass "$STOREPASS" \
    | grep -E 'Owner:|Issuer:|Valid from:|SHA256:|Signature algorithm' || true
  unset STOREPASS
  exit 0
fi

if ! command -v keytool >/dev/null 2>&1; then
  echo "ERROR: keytool not found. Install openjdk-17-jdk-headless."
  exit 1
fi
if ! command -v openssl >/dev/null 2>&1; then
  echo "ERROR: openssl not found."
  exit 1
fi

STOREPASS="$(openssl rand -base64 32 | tr -d '=+/\n' | cut -c1-32)"
KEYPASS="$STOREPASS"

echo "Generating RSA-4096 release keystore (validity: 9125 days / ~25 years)..."
keytool -genkeypair -v \
  -keystore "$KEYSTORE_FILE" \
  -storetype PKCS12 \
  -alias "$KEY_ALIAS" \
  -keyalg RSA \
  -keysize 4096 \
  -sigalg SHA256withRSA \
  -validity 9125 \
  -dname "$DNAME" \
  -storepass "$STOREPASS" \
  -keypass "$KEYPASS"

cat > "$PROPS_FILE" <<EOF
storeFile=$KEYSTORE_FILE
storePassword=$STOREPASS
keyAlias=$KEY_ALIAS
keyPassword=$KEYPASS
EOF

chmod 600 "$KEYSTORE_FILE" "$PROPS_FILE"

echo "=== PUBLIC CERT FINGERPRINT ==="
keytool -list -v -keystore "$KEYSTORE_FILE" -alias "$KEY_ALIAS" -storepass "$STOREPASS" \
  | grep -E 'Owner:|Issuer:|Valid from:|SHA256:|Signature algorithm' || true
unset STOREPASS KEYPASS

echo ""
echo "OK: Keystore created at $KEYSTORE_FILE (mode 600)"
echo "OK: Config created at   $PROPS_FILE (mode 600)"
echo "CRITICAL: Back up BOTH files OFFLINE (encrypted password manager + USB)."
echo "Losing this keystore makes updating installed APKs impossible."
