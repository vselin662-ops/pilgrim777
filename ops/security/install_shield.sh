#!/usr/bin/env bash
set -euo pipefail

# Idempotent installer for Piligrim Active Defense (anti-scanner tarpit + "ИИСУС ЖИВ" decoy + fail2ban).
# Never touches SSH, VPN UDP/TCP ports (443/udp, 8443/udp, 8444/tcp), or legitimate APK/API paths.

if [ "$(id -u)" -ne 0 ]; then
  echo "Run as root: sudo bash ops/security/install_shield.sh"
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
TARPIT_USER="piligrim-tarpit"
TARPIT_DIR="/opt/piligrim-security"
DECOY_DIR="/var/www/piligrim-decoy"
SEC_LOG="/var/log/piligrim-security.log"
NGINX_DECOY_LOG="/var/log/nginx/piligrim-decoy.log"

echo "[1/6] Preparing unprivileged user and decoy assets (ИИСУС ЖИВ)..."
if ! id -u "$TARPIT_USER" >/dev/null 2>&1; then
  useradd --system --no-create-home --shell /usr/sbin/nologin "$TARPIT_USER"
fi

install -d -m 0755 "$DECOY_DIR" "$TARPIT_DIR"
if [ -f "$REPO_DIR/public/assets/jesus-alive-decoy.png" ]; then
  install -m 0644 "$REPO_DIR/public/assets/jesus-alive-decoy.png" "$DECOY_DIR/jesus-alive.png"
fi

if [ -f /usr/local/share/icon_braille.txt ]; then
  install -m 0644 /usr/local/share/icon_braille.txt "$DECOY_DIR/banner.txt"
else
  install -m 0644 "$SCRIPT_DIR/banner.txt" "$DECOY_DIR/banner.txt"
fi

touch "$SEC_LOG" "$NGINX_DECOY_LOG"
chown "$TARPIT_USER:adm" "$SEC_LOG" 2>/dev/null || chown "$TARPIT_USER:$TARPIT_USER" "$SEC_LOG"
chmod 0640 "$SEC_LOG" "$NGINX_DECOY_LOG"

echo "[2/6] Installing bounded tarpit daemon..."
install -m 0755 "$SCRIPT_DIR/tarpit_server.py" "$TARPIT_DIR/tarpit_server.py"
python3 "$TARPIT_DIR/tarpit_server.py" --selftest

cat > /etc/systemd/system/piligrim-tarpit.service <<'EOF'
[Unit]
Description=Piligrim Bounded Decoy Tarpit (127.0.0.1:18089)
After=network.target

[Service]
Type=simple
User=piligrim-tarpit
Group=piligrim-tarpit
EnvironmentFile=-/etc/piligrim/ops.env
Environment=PILIGRIM_TARPIT_HOST=127.0.0.1
Environment=PILIGRIM_TARPIT_PORT=18089
Environment=PILIGRIM_TARPIT_MAX_CONNS=64
Environment=PILIGRIM_DECOY_PNG=/var/www/piligrim-decoy/jesus-alive.png
Environment=PILIGRIM_DECOY_BANNER=/var/www/piligrim-decoy/banner.txt
Environment=PILIGRIM_SECURITY_LOG=/var/log/piligrim-security.log
ExecStart=/usr/bin/python3 /opt/piligrim-security/tarpit_server.py
Restart=on-failure
RestartSec=3

# Hardening & strict resource caps (prevents self-DoS)
NoNewPrivileges=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectSystem=strict
ProtectHome=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
ReadWritePaths=/var/log/piligrim-security.log
ReadOnlyPaths=/var/www/piligrim-decoy
MemoryMax=64M
CPUQuota=15%
TasksMax=32

[Install]
WantedBy=multi-user.target
EOF

echo "[3/6] Starting piligrim-tarpit service..."
systemctl daemon-reload
systemctl enable piligrim-tarpit
systemctl restart piligrim-tarpit

echo "[4/6] Installing nginx HTTP zones and snippet..."
install -d -m 0755 /etc/nginx/conf.d /etc/nginx/snippets
install -m 0644 "$SCRIPT_DIR/decoy-http-zones.conf" /etc/nginx/conf.d/piligrim-http-zones.conf
install -m 0644 "$SCRIPT_DIR/decoy-nginx-snippet.conf" /etc/nginx/snippets/piligrim-decoy.conf

echo "[5/6] Installing fail2ban filters and jails..."
if command -v fail2ban-client >/dev/null 2>&1; then
  install -m 0644 "$SCRIPT_DIR/fail2ban/piligrim-decoy.conf" /etc/fail2ban/filter.d/piligrim-decoy.conf
  install -m 0644 "$SCRIPT_DIR/fail2ban/piligrim-canary.conf" /etc/fail2ban/filter.d/piligrim-canary.conf
  install -m 0644 "$SCRIPT_DIR/fail2ban/piligrim-decoy.local" /etc/fail2ban/jail.d/piligrim-decoy.local
  systemctl enable fail2ban
  systemctl restart fail2ban
  fail2ban-client status piligrim-decoy || true
  fail2ban-client status piligrim-canary || true
  fail2ban-client status piligrim-burst || true
else
  echo "WARN: fail2ban is not installed yet. Install with: sudo apt install -y fail2ban"
fi

echo "[6/6] Validating nginx configuration..."
if nginx -t; then
  systemctl reload nginx
  echo "DONE: nginx reloaded."
else
  echo "WARN: nginx -t failed. Check /etc/nginx/conf.d/piligrim-http-zones.conf and your site config."
  exit 1
fi

if ! grep -rq "piligrim-decoy.conf" /etc/nginx/sites-enabled/ 2>/dev/null; then
  echo ""
  echo "NEXT STEP (one time): add this line inside your HTTPS server { listen 443 ... } block:"
  echo "    include /etc/nginx/snippets/piligrim-decoy.conf;"
  echo "Then run: sudo nginx -t && sudo systemctl reload nginx"
fi
echo ""
echo "Shield ready. Verify locally with:"
echo "  curl -i -H 'Accept: text/html' -H 'X-Orig-URI: /.env' http://127.0.0.1:18089/ | head -n 20"
