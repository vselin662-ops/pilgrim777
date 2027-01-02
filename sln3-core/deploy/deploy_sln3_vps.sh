#!/usr/bin/env bash
set -euo pipefail

# SLN-3 v3 (Chameleon-2026) VPS Deployer
# Usage:
#   Exit node (foreign VPS):  bash deploy_sln3_vps.sh --role exit [--udp-port 9443] [--split-port 8444] [--decoy-port 80]
#   Bridge node (RF cloud):   bash deploy_sln3_vps.sh --role bridge --exit-host <EXIT_HOST> --exit-port 9443 [--udp-port 9443]

ROLE="exit"
UDP_PORT="8443"
SPLIT_PORT="8444"
DECOY_HOST="127.0.0.1"
DECOY_PORT="80"
EXIT_HOST=""
EXIT_PORT="8443"
INSTALL_DIR="/opt/sln3_v3"
CONF_DIR="/etc/sln3"

while [ $# -gt 0 ]; do
  case "$1" in
    --role) ROLE="$2"; shift 2 ;;
    --udp-port) UDP_PORT="$2"; shift 2 ;;
    --split-port) SPLIT_PORT="$2"; shift 2 ;;
    --decoy-host) DECOY_HOST="$2"; shift 2 ;;
    --decoy-port) DECOY_PORT="$2"; shift 2 ;;
    --exit-host) EXIT_HOST="$2"; shift 2 ;;
    --exit-port) EXIT_PORT="$2"; shift 2 ;;
    *) echo "Unknown option: $1"; exit 1 ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "$0")/.." && pwd)"

echo "[1/5] Checking build toolchain..."
MISSING_PKGS=""
command -v g++ >/dev/null 2>&1 || MISSING_PKGS="$MISSING_PKGS g++"
command -v cmake >/dev/null 2>&1 || MISSING_PKGS="$MISSING_PKGS cmake"
command -v make >/dev/null 2>&1 || MISSING_PKGS="$MISSING_PKGS make"
command -v ip >/dev/null 2>&1 || MISSING_PKGS="$MISSING_PKGS iproute2"
command -v iptables >/dev/null 2>&1 || MISSING_PKGS="$MISSING_PKGS iptables"
if [ -n "$MISSING_PKGS" ]; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  # shellcheck disable=SC2086
  apt-get install -y -qq $MISSING_PKGS >/dev/null
else
  echo "All build tools already installed — skipping apt-get."
fi

echo "[2/5] Building SLN-3 v3 C++20 core..."
rm -rf "$INSTALL_DIR"
mkdir -p "$INSTALL_DIR"
cp -r "$SCRIPT_DIR/include" "$SCRIPT_DIR/src" "$SCRIPT_DIR/tests" "$SCRIPT_DIR/CMakeLists.txt" "$INSTALL_DIR/"

cmake -S "$INSTALL_DIR" -B "$INSTALL_DIR/build" -DCMAKE_BUILD_TYPE=Release
cmake --build "$INSTALL_DIR/build" -j"$(nproc)"
ctest --test-dir "$INSTALL_DIR/build" --output-on-failure

install -m 0755 "$INSTALL_DIR/build/sln3_server" /usr/local/bin/sln3-server
install -m 0755 "$INSTALL_DIR/build/sln3_keygen" /usr/local/bin/sln3-keygen

echo "[3/5] Applying kernel sysctl tuning (BBR, IPv4 forward, UDP buffers)..."
cat >/etc/sysctl.d/99-sln3-v3.conf <<'SYSCTL'
net.ipv4.ip_forward = 1
net.core.default_qdisc = fq
net.ipv4.tcp_congestion_control = bbr
net.core.rmem_max = 16777216
net.core.wmem_max = 16777216
net.core.rmem_default = 1048576
net.core.wmem_default = 1048576
net.core.somaxconn = 4096
net.core.netdev_max_backlog = 8192
net.ipv4.tcp_rmem = 4096 131072 16777216
net.ipv4.tcp_wmem = 4096 131072 16777216
net.ipv4.tcp_mtu_probing = 1
net.ipv4.tcp_fastopen = 3
SYSCTL
sysctl --system >/dev/null
# Raise conntrack ceiling if nf_conntrack module is loaded (1000 users ~= 50k-100k flows)
sysctl -w net.netfilter.nf_conntrack_max=262144 >/dev/null 2>&1 || true

mkdir -p "$CONF_DIR"
chmod 700 "$CONF_DIR"

if [ "$ROLE" = "bridge" ]; then
  if [ -z "$EXIT_HOST" ]; then
    echo "ERROR: --exit-host is required for --role bridge"
    exit 1
  fi
  echo "[4/5] Configuring SLN-3 Bridge systemd unit -> $EXIT_HOST:$EXIT_PORT ..."
  cat >/etc/systemd/system/sln3-v3.service <<UNIT
[Unit]
Description=Piligrim SLN-3 v3 Opaque Bridge Relay
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
ExecStart=/usr/local/bin/sln3-server --role bridge --udp-port ${UDP_PORT} --exit-host ${EXIT_HOST} --exit-port ${EXIT_PORT}
Restart=always
RestartSec=2
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
UNIT
else
  echo "[4/5] Configuring SLN-3 Exit peer store, TUN setup & clean IPv4 NAT..."
  if [ ! -f "$CONF_DIR/peers.conf" ]; then
    sln3-keygen 1 > "$CONF_DIR/peers.conf"
    chmod 600 "$CONF_DIR/peers.conf"
    echo "Generated initial SLN-3 peer credential in $CONF_DIR/peers.conf:"
    cat "$CONF_DIR/peers.conf"
  fi

  WAN_IF="$(ip -4 route show default | awk '{print $5; exit}')"
  cat >/usr/local/bin/sln3-net-up.sh <<NETUP
#!/usr/bin/env bash
set -e
ip tuntap add dev sln3tun0 mode tun 2>/dev/null || true
ip addr replace 10.93.0.1/20 dev sln3tun0
# 1240 inner MTU keeps outer encrypted UDP packets <=1315B (avoids LTE/PPPoE fragmentation drops)
ip link set dev sln3tun0 mtu 1240 up
if [ -n "$WAN_IF" ]; then
  iptables -t nat -C POSTROUTING -s 10.93.0.0/20 -o "$WAN_IF" -j MASQUERADE 2>/dev/null || \
    iptables -t nat -A POSTROUTING -s 10.93.0.0/20 -o "$WAN_IF" -j MASQUERADE
  # Force instant QUIC (UDP:443) -> HTTP/2 TCP+BBR fallback for YouTube/Instagram/TikTok (avoids UDP-in-UDP stalls)
  iptables -C FORWARD -i sln3tun0 -o "$WAN_IF" -p udp --dport 443 -j REJECT --reject-with icmp-port-unreachable 2>/dev/null || \
    iptables -I FORWARD 1 -i sln3tun0 -o "$WAN_IF" -p udp --dport 443 -j REJECT --reject-with icmp-port-unreachable
  iptables -C FORWARD -i sln3tun0 -o "$WAN_IF" -j ACCEPT 2>/dev/null || \
    iptables -A FORWARD -i sln3tun0 -o "$WAN_IF" -j ACCEPT
  iptables -C FORWARD -i "$WAN_IF" -o sln3tun0 -m state --state RELATED,ESTABLISHED -j ACCEPT 2>/dev/null || \
    iptables -A FORWARD -i "$WAN_IF" -o sln3tun0 -m state --state RELATED,ESTABLISHED -j ACCEPT
  # TCP MSS clamping prevents TLS stalls on mobile LTE & Wi-Fi PMTU
  iptables -t mangle -C FORWARD -i sln3tun0 -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --set-mss 1180 2>/dev/null || \
    iptables -t mangle -A FORWARD -i sln3tun0 -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --set-mss 1180
  iptables -t mangle -C FORWARD -o sln3tun0 -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --set-mss 1180 2>/dev/null || \
    iptables -t mangle -A FORWARD -o sln3tun0 -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --set-mss 1180
fi
NETUP
  chmod 0755 /usr/local/bin/sln3-net-up.sh

  cat >/etc/systemd/system/sln3-v3.service <<UNIT
[Unit]
Description=Piligrim SLN-3 v3 Chameleon Exit Node
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
RuntimeDirectory=sln3
RuntimeDirectoryMode=0755
ExecStartPre=/usr/local/bin/sln3-net-up.sh
ExecStart=/usr/local/bin/sln3-server --role exit --udp-port ${UDP_PORT} --split-port ${SPLIT_PORT} --tun sln3tun0 --peers ${CONF_DIR}/peers.conf --stats-file /run/sln3/stats.json --decoy-host ${DECOY_HOST} --decoy-port ${DECOY_PORT}
Restart=always
RestartSec=2
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
UNIT
fi

echo "[5/5] Enabling & restarting sln3-v3.service..."
systemctl daemon-reload
systemctl enable sln3-v3.service
systemctl restart sln3-v3.service
systemctl status sln3-v3.service --no-pager || true
