# Piligrim Active Defense (Canary + Decoy + Fail2Ban)

Законная активная оборона без взлома чужих машин и без риска для собственного сервера:
- Приманки и Canary-маршруты возвращают быстрый `HTTP 404` с вашей точной иконкой «ИИСУС ЖИВ».
- Любое попадание в Canary-ловушку (`/admin/export-keys`, `/internal/secrets`, `/api/v1/admin/tokens`, `/vpn/master.key` и др.) и каждые 10 повторов скана с одного IP отправляют оповещение в Telegram (с защитой от спама: не чаще 1 раза в 10 мин на IP и 12 в час глобально).
- Обезличенные строки пишутся в `PILIGRIM_SECURITY_LOG` (например, `/var/log/piligrim-security.log`) и `nginx/piligrim-decoy.log` для автоматического бана по HTTP/HTTPS через `fail2ban` (SSH и VPN-порты не затрагиваются).

## Включение на VPS (после `git pull`)

```bash
# 1. Создать файлы логов (если ещё нет)
sudo touch /var/log/piligrim-security.log /var/log/nginx/piligrim-decoy.log
sudo chmod 640 /var/log/piligrim-security.log /var/log/nginx/piligrim-decoy.log

# 2. Установить фильтры и джейлы fail2ban
sudo cp ops/security/fail2ban/piligrim-decoy.conf /etc/fail2ban/filter.d/
sudo cp ops/security/fail2ban/piligrim-canary.conf /etc/fail2ban/filter.d/
sudo cp ops/security/fail2ban/piligrim-decoy.local /etc/fail2ban/jail.d/

# 3. Задать в окружении сервиса (не в git!):
#    PILIGRIM_SECURITY_LOG=/var/log/piligrim-security.log
#    TELEGRAM_BOT_TOKEN=<ваш_токен>
#    TELEGRAM_CHAT_ID=<ваш_chat_id>

# 4. Подключить ops/security/decoy-nginx-snippet.conf в server{} и перезагрузить
sudo nginx -t && sudo systemctl reload nginx
sudo systemctl restart fail2ban
sudo fail2ban-client status piligrim-decoy
sudo fail2ban-client status piligrim-canary
```
