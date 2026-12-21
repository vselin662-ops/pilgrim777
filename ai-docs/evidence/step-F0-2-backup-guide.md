# П-02 (часть Ф0-2) · Хранение и резервное копирование релизного keystore
Дата (UTC): 2026-12-21

## Где хранится ключ (вне git-репозитория)
- Каталог на VPS: `/root/.piligrim-keys/` (права `700`)
- Файл ключа: `/root/.piligrim-keys/piligrim-release.jks` (PKCS12, RSA-4096, SHA256withRSA, срок 9125 дней / ~25 лет, права `600`)
- Конфиг паролей: `/root/.piligrim-keys/keystore.properties` (права `600`)
- В git запрещены правилами `.gitignore`: `*.jks`, `*.keystore`, `keystore.properties`

## Обязательный офлайн-бэкап (правило 2 независимых копий)
1. На VPS упаковать и зашифровать архив паролем из менеджера паролей (не хранить незашифрованным вне VPS):
   ```bash
   tar -czf - -C /root .piligrim-keys | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -out /root/piligrim-release-backup.tar.gz.enc
   ```
2. Скачать `/root/piligrim-release-backup.tar.gz.enc` на личный ПК через `scp` и сохранить:
   - Копия 1: зашифрованное хранилище/менеджер паролей (Bitwarden / KeePassXC).
   - Копия 2: отдельный офлайн USB-носитель.
3. После проверки восстановления (см. ниже) удалить временный `/root/piligrim-release-backup.tar.gz.enc` с VPS.
4. Отдельно сохранить публичный SHA-256 отпечаток сертификата (он НЕ секрет — нужен для проверки подлинности обновлений и `apksigner verify`).

## Проверка восстановления (выполнить один раз после создания бэкапа)
```bash
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in piligrim-release-backup.tar.gz.enc | tar -tzf -
```
Ожидаемый вывод: `.piligrim-keys/piligrim-release.jks` и `.piligrim-keys/keystore.properties`.

## Условие для CI/CD (к шагу Ф0-4)
В GitHub/GitLab Secrets сохраняются только:
- `PILIGRIM_KEYSTORE_B64` (`base64 -w0 piligrim-release.jks`)
- `PILIGRIM_KEYSTORE_PASSWORD`
- `PILIGRIM_KEY_ALIAS` (`piligrim`)
- `PILIGRIM_KEY_PASSWORD`
Никогда не передавать `.jks` или пароли в git, `/ai-docs/`, чат или логи сборок.
