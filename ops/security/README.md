# Piligrim Active Defense (Canary + Tarpit + «ИИСУС ЖИВ» Decoy + Fail2Ban)

Законная активная оборона против автоматических сканеров и ИИ-ботов (включая сценарии класса *Artex*) без взлома чужих машин и без риска само-DoS:
- Все Canary-ловушки (`/admin/export-keys`, `/internal/secrets`, `/vpn/master.key`, `/aws/credentials`, `/metrics` и др.), скрытые файлы (`.env`, `.git`) и типовые пути сканирования отдают **`HTTP 404`** с вашей точной картинкой **«ИИСУС ЖИВ»** (`public/assets/jesus-alive-decoy.png` в HTML-ответе и `icon_braille.txt` / `banner.txt` для текстовых запросов).
- Локальный ограниченный **tarpit** (`127.0.0.1:18089`, максимум 64 одновременных соединения, потолок 64 МБ ОЗУ и 15% CPU) медленно отдаёт приманку сканеру, тратя его время и потоки. При перегрузке или остановке `nginx` мгновенно отдаёт статический `404` с баннером.
- Известные User-Agent автоматических сканеров сбрасываются сразу (`444`), не доходя до бэкенда.
- Обезличенные события пишутся в `/var/log/piligrim-security.log` и `/var/log/nginx/piligrim-decoy.log` и банятся через `fail2ban` **только по портам HTTP/HTTPS** (`SSH` и VPN-порты `443/udp`, `8443/udp`, `8444/tcp` не затрагиваются):
  - `piligrim-canary` — 1 попадание = бан `24ч` + оповещение в Telegram (не чаще 1 раза в 10 мин на IP и 10/час глобально).
  - `piligrim-decoy` — 3 попадания за `10м` = бан `24ч`.
  - `piligrim-burst` — 12 попаданий за `1м` = бан `48ч`.

## Установка на VPS (одна команда после `git pull`)

```bash
cd /root/pilgrim777 && git pull
sudo bash ops/security/install_shield.sh
```

Если в `/etc/nginx/sites-enabled/` ещё не подключён сниппет, добавьте внутрь блока `server { listen 443 ssl ... }`:

```nginx
include /etc/nginx/snippets/piligrim-decoy.conf;
```

И примените:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

Опционально для Telegram-оповещений о Canary-ловушках задайте в `/etc/piligrim/ops.env` (не в git!):
```env
TELEGRAM_BOT_TOKEN=<ваш_токен>
TELEGRAM_CHAT_ID=<ваш_chat_id>
```

Проверка:
```bash
sudo systemctl status piligrim-tarpit --no-pager
sudo fail2ban-client status piligrim-canary piligrim-decoy piligrim-burst
```
