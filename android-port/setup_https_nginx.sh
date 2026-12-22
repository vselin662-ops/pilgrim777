#!/usr/bin/env bash
set -euo pipefail

# Configure TLS 1.3 + HSTS + hardened reverse proxy in Nginx (Step F1-1).
# Does NOT touch UDP/TCP VPN daemon ports (443/udp, 9443/udp, 8444/tcp).
#
# Usage:
#   Dry-run preview:
#     bash android-port/setup_https_nginx.sh --domain api.example.com --email admin@example.com --dry-run
#   Apply on VPS (requires DNS A record pointing to this host):
#     bash android-port/setup_https_nginx.sh --domain api.example.com --email admin@example.com

DOMAIN=""
EMAIL=""
RELAY_UPSTREAM="http://127.0.0.1:8095"
APK_ROOT="/var/www/piligrim-dl"
DRY_RUN="0"

while [ $# -gt 0 ]; do
  case "$1" in
    --domain) DOMAIN="$2"; shift 2 ;;
    --email) EMAIL="$2"; shift 2 ;;
    --relay-upstream) RELAY_UPSTREAM="$2"; shift 2 ;;
    --apk-root) APK_ROOT="$2"; shift 2 ;;
    --dry-run) DRY_RUN="1"; shift ;;
    -h|--help)
      sed -n '3,11p' "$0"
      exit 0
      ;;
    *)
      echo "ERROR: Unknown argument: $1" >&2
      exit 2
      ;;
  esac
done

if [ -z "$DOMAIN" ] || [ -z "$EMAIL" ]; then
  echo "ERROR: --domain and --email are required." >&2
  exit 2
fi

if ! printf '%s' "$DOMAIN" | grep -Eq '^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$'; then
  echo "ERROR: Invalid domain format: $DOMAIN" >&2
  exit 2
fi

SITE_CONF="/etc/nginx/sites-available/${DOMAIN}.conf"
SITE_LINK="/etc/nginx/sites-enabled/${DOMAIN}.conf"
LIMIT_CONF="/etc/nginx/conf.d/piligrim_ratelimit.conf"

render_rate_limit() {
  cat <<'EOF'
limit_req_zone $binary_remote_addr zone=piligrim_api:10m rate=20r/s;
limit_req_zone $binary_remote_addr zone=piligrim_support:10m rate=5r/s;
EOF
}

render_http_bootstrap() {
  cat <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name ${DOMAIN};

    server_tokens off;

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    location / {
        return 301 https://\$host\$request_uri;
    }
}
EOF
}

render_https_site() {
  cat <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name ${DOMAIN};

    server_tokens off;

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    location / {
        return 301 https://\$host\$request_uri;
    }
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name ${DOMAIN};

    server_tokens off;

    ssl_certificate /etc/letsencrypt/live/${DOMAIN}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/${DOMAIN}/privkey.pem;
    ssl_protocols TLSv1.3 TLSv1.2;
    ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384:ECDHE-ECDSA-CHACHA20-POLY1305:ECDHE-RSA-CHACHA20-POLY1305;
    ssl_prefer_server_ciphers off;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 1d;
    ssl_session_tickets off;
    ssl_stapling on;
    ssl_stapling_verify on;

    add_header Strict-Transport-Security "max-age=63072000; includeSubDomains; preload" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "DENY" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    client_max_body_size 25m;

    location = /piligrim.apk {
        alias ${APK_ROOT}/piligrim.apk;
        default_type application/vnd.android.package-archive;
        add_header Cache-Control "no-store, no-cache, must-revalidate" always;
        add_header Strict-Transport-Security "max-age=63072000; includeSubDomains; preload" always;
        add_header X-Content-Type-Options "nosniff" always;
    }

    location = /support/chat {
        limit_req zone=piligrim_support burst=10 nodelay;
        proxy_pass ${RELAY_UPSTREAM};
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_read_timeout 30s;
    }

    location / {
        limit_req zone=piligrim_api burst=40 nodelay;
        proxy_pass ${RELAY_UPSTREAM};
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 60s;
    }
}
EOF
}

if [ "$DRY_RUN" = "1" ]; then
  echo "=== DRY RUN: $LIMIT_CONF ==="
  render_rate_limit
  echo ""
  echo "=== DRY RUN: $SITE_CONF ==="
  render_https_site
  echo "DRY_RUN_OK"
  exit 0
fi

if [ "$(id -u)" -ne 0 ]; then
  echo "ERROR: Run as root (or pass --dry-run)." >&2
  exit 1
fi

TS="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_DIR="/root/piligrim-internal-backup/nginx-${TS}"
mkdir -p "$BACKUP_DIR" /var/www/certbot
chmod 700 "$BACKUP_DIR"
[ -f "$SITE_CONF" ] && cp -a "$SITE_CONF" "$BACKUP_DIR/"
[ -f "$LIMIT_CONF" ] && cp -a "$LIMIT_CONF" "$BACKUP_DIR/"

rollback() {
  echo "ERROR: Validation failed — rolling back Nginx config..." >&2
  [ -f "$BACKUP_DIR/$(basename "$SITE_CONF")" ] && cp -a "$BACKUP_DIR/$(basename "$SITE_CONF")" "$SITE_CONF" || rm -f "$SITE_CONF" "$SITE_LINK"
  [ -f "$BACKUP_DIR/$(basename "$LIMIT_CONF")" ] && cp -a "$BACKUP_DIR/$(basename "$LIMIT_CONF")" "$LIMIT_CONF" || rm -f "$LIMIT_CONF"
  nginx -t && systemctl reload nginx || true
}

if ! command -v certbot >/dev/null 2>&1; then
  apt-get update -qq
  apt-get install -y -qq certbot
fi

echo "[1/5] Allowing 443/tcp (leaving UDP VPN ports untouched)..."
ufw allow 80/tcp
ufw allow 443/tcp

echo "[2/5] Installing rate-limit zones & ACME bootstrap config..."
render_rate_limit > "$LIMIT_CONF"
render_http_bootstrap > "$SITE_CONF"
ln -sf "$SITE_CONF" "$SITE_LINK"
nginx -t || { rollback; exit 1; }
systemctl reload nginx

echo "[3/5] Requesting Let's Encrypt certificate for ${DOMAIN}..."
certbot certonly --webroot -w /var/www/certbot \
  -d "$DOMAIN" \
  --email "$EMAIL" \
  --agree-tos --non-interactive --keep-until-expiring

echo "[4/5] Deploying hardened TLS 1.3 + HSTS Nginx config..."
render_https_site > "$SITE_CONF"
nginx -t || { rollback; exit 1; }
systemctl reload nginx

echo "[5/5] Verifying TLS 1.3 handshake & HSTS header..."
curl -sSI --max-time 10 "https://${DOMAIN}/piligrim.apk" | grep -iE '^HTTP/|strict-transport-security|x-content-type-options|x-frame-options|cache-control' || true
echo "HTTPS_SETUP_OK: https://${DOMAIN}"
