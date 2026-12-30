# Piligrim Ops (GitOps · ChatOps · IaC · FinOps)

All credentials stay outside git in `/etc/piligrim/ops.env` (`chmod 600`) or GitHub Secrets.

- **GitOps (`ops/gitops/`)**:
  - `gitops-sync.sh`: drift-safe `main` sync (refuses to overwrite local edits, checks shell/Python syntax before restart, verifies `/health`, notifies ChatOps).
  - `piligrim-gitops.service` + `piligrim-gitops.timer`: runs every 5 minutes when enabled.
  - `docker-compose.yml`: non-root, `read_only`, `cap_drop: ALL`, resource-capped web/relay deployment.
- **ChatOps (`ops/chatops/`)**:
  - `notify.sh`: Telegram / HTTPS webhook alert helper.
  - `telegram_ops_bot.py`: fail-closed allowlisted bot (`TELEGRAM_BOT_TOKEN`, `OPS_ALLOWED_CHAT_IDS`) with `/status`, `/health`, `/disk`, `/cost`, `/sync`.
- **IaC (`ops/iac/`)**:
  - `terraform/`: provider-neutral firewall rules (`22/tcp`, `80/tcp`, `443/tcp`, `443/udp`, `9443/udp`, `8444/tcp`) and FinOps limits.
  - `ansible/site.yml`: VPS hardening baseline (UFW, fail2ban, unattended-upgrades, `0600` on `/etc/sln3/peers.conf`, journal cap, systemd timers).
- **FinOps (`ops/finops/`)**:
  - `budget_guard.json`: VPS/AI/GPU/disk/log guardrails.
  - `cleanup_disk.sh` + `piligrim-finops.timer`: daily cleanup of stale `/tmp` artifacts, expired relay media, and journal logs with disk-usage alerts.
