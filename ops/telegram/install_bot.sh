#!/usr/bin/env bash
set -euo pipefail

# Установщик голосового Telegram-бота и автопостинга в канал @selindobro
# Работает отдельным процессом (порт 3000) — VPN и server_messenger.py (порт 8095) не затрагиваются.

if [[ "${EUID}" -ne 0 ]]; then
  echo "Запустите от root: sudo bash ops/telegram/install_bot.sh"
  exit 1
fi

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_DIR="/etc/piligrim"
ENV_FILE="${ENV_DIR}/telegram.env"
STATE_DIR="/var/lib/piligrim"
SERVICE_FILE="/etc/systemd/system/piligrim-tg-bot.service"

mkdir -p "${ENV_DIR}" "${STATE_DIR}"
chmod 700 "${ENV_DIR}"
chmod 750 "${STATE_DIR}"

if [[ ! -f "${ENV_FILE}" ]]; then
  WEBHOOK_SECRET="$(openssl rand -hex 24 2>/dev/null || python3 -c 'import secrets; print(secrets.token_hex(24))')"
  cat > "${ENV_FILE}" <<EOF
NODE_ENV=production
PORT=3000
PUBLIC_URL=https://selin777ru.duckdns.org

# Секреты (заполните один раз здесь, файл защищён правами 0600)
TELEGRAM_BOT_TOKEN=
TELEGRAM_WEBHOOK_SECRET=${WEBHOOK_SECRET}
GEMINI_API_KEY=

# Бесплатные внешние модели с открытыми весами (необязательно, можно заполнить 1-3 ключа)
GROQ_API_KEY=
OPENROUTER_API_KEY=
CEREBRAS_API_KEY=
HF_API_TOKEN=

# Голосовой бот (всегда отвечает голосом, открытая справка из Википедии включена)
TELEGRAM_ALWAYS_VOICE=1
TELEGRAM_TTS_VOICE=Kore
TELEGRAM_OPEN_RAG=1

# Автопостинг в @selindobro: стихи с картинками (5 раз в сутки) и живые сводки рынков (2 раза в сутки)
TELEGRAM_CHANNEL_AUTOPOST=1
TELEGRAM_CHANNEL_ID=@selindobro
TELEGRAM_CHANNEL_POST_TIMES=08:00,11:30,15:00,18:30,21:30
TELEGRAM_MARKET_AUTOPOST=1
TELEGRAM_MARKET_POST_TIMES=10:00,19:30
TELEGRAM_CHANNEL_TZ=Europe/Moscow
TELEGRAM_CHANNEL_VOICE=0
TELEGRAM_CHANNEL_STATE_FILE=/var/lib/piligrim/channel-poster.json
EOF
  chmod 600 "${ENV_FILE}"
  echo "[OK] Создан ${ENV_FILE} — впишите TELEGRAM_BOT_TOKEN (и при желании GEMINI_API_KEY / GROQ_API_KEY / OPENROUTER_API_KEY)."
else
  echo "[OK] ${ENV_FILE} уже существует, не перезаписываю."
fi

install -m 0644 "${REPO_DIR}/ops/telegram/nginx-webhook-snippet.conf" /etc/nginx/snippets/piligrim-tg-webhook.conf

cat > "${SERVICE_FILE}" <<EOF
[Unit]
Description=Piligrim Telegram Voice AI Bot & @selindobro Autoposter
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=${REPO_DIR}
EnvironmentFile=${ENV_FILE}
ExecStart=${REPO_DIR}/node_modules/.bin/tsx server.ts
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ReadWritePaths=${STATE_DIR}

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
echo "[OK] Служба piligrim-tg-bot.service установлена."
echo ""
echo "Дальше 3 шага:"
echo "  1) Убедитесь, что бот добавлен администратором в @selindobro с правом «Публикация сообщений»."
echo "  2) Впишите TELEGRAM_BOT_TOKEN (и ключи ИИ) в ${ENV_FILE}:  nano ${ENV_FILE}"
echo "  3) Добавьте в ваш конфиг nginx (внутри server { ... } для selin777ru.duckdns.org):"
echo "       include /etc/nginx/snippets/piligrim-tg-webhook.conf;"
echo "     затем выполните:"
echo "       nginx -t && systemctl reload nginx"
echo "       systemctl enable --now piligrim-tg-bot"
echo ""
echo "Мгновенная проверка первого поста в @selindobro:"
echo "  set -a && source ${ENV_FILE} && set +a && npx tsx -e \"import('./telegramChannelPoster.ts').then(m => m.postNextScriptureToChannel().then(console.log))\""
echo "Проверка логов:"
echo "  journalctl -u piligrim-tg-bot -n 40 --no-pager"
