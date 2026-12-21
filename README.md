# PILIGRIM

Кроссплатформенный клиент защищённого туннеля (`SLN-3`, C++20), WebRTC-коммуникаций и мессенджера без обязательной привязки к номеру телефона.

![C++20](https://img.shields.io/badge/C%2B%2B-20-00599C?style=flat-square&logo=cplusplus&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Android](https://img.shields.io/badge/Android-VpnService%20%2F%20NDK-3DDC84?style=flat-square&logo=android&logoColor=white)
![React](https://img.shields.io/badge/React-Vite-646CFF?style=flat-square&logo=vite&logoColor=white)

---

## Решаемая задача

В сетях с агрессивной фильтрацией, потерей UDP и жёсткими ограничениями на SMS-авторизацию типовые связки VPN + мессенджер ломаются в трёх точках: сигнатуры рукопожатий детектируются на первом пакете, смена сети Wi-Fi ↔ LTE рвёт сессию, а регистрация требует передачи номера телефона.

PILIGRIM закрывает это одной кодовой базой:

- **Транспорт без открытой сигнатуры (`SLN-3`)** — рукопожатие и пакеты данных не содержат ASCII-маркеров протокола; неподтверждённые активные пробы (HTTP/TLS) отклоняются без ответа.
- **Переживание смены сети и блокировок UDP** — роуминг IP (Wi-Fi ↔ LTE) на лету с защитой от replay, резервные режимы `UDP` / `Split-16K TCP` / `TURN-relay`.
- **Единое приложение для связи** — мессенджер, аудио/видеозвонки WebRTC, гостевые комнаты в браузере (`?call=NGR-XXXX`) и эфиры (WebRTC / WHEP / HLS) с входом по `@handle` и Crypto ID.
- **Слепое сопоставление контактов** — на клиенте считается `SHA-256("NGR_CONTACT_V1:<digits>")`; исходные номера телефонной книги не передаются и не сохраняются на релее.

---

## Архитектура

```text
+-------------------------------------------------------------------+
|  Client UI (src/) — React + Vite + TypeScript                     |
|  Web / PWA / Android WebView (unified interface)                  |
+-------------------------------+-----------------------------------+
                                | JS <-> Kotlin bridge
+-------------------------------v-----------------------------------+
|  Android Host (android-port/)                                     |
|  MainActivity.kt · Sln1VpnService.kt · Sln3Core.kt (R8 full mode) |
|  Split routing (app exceptions) · Kill Switch                     |
+-------------------------------+-----------------------------------+
                                | JNI / C ABI
+-------------------------------v-----------------------------------+
|  Transport Core (sln3-core/, C++20)                               |
|  Zero-signature wire framing · Replay filter · Wi-Fi/LTE roaming  |
|  Modes: UDP | Split-16K TCP | TURN-wrapped relay | Exit / Bridge  |
+-------------------------------+-----------------------------------+
                                |
+-------------------------------v-----------------------------------+
|  Messaging & Signaling                                            |
|  cpp20-core/ (standalone C++20 relay, SHA-256 matcher, C ABI)     |
|  android-port/server_messenger.py (HTTP/JSON relay reference)     |
+-------------------------------------------------------------------+
```

---

## Структура репозитория

| Путь | Назначение |
| --- | --- |
| `src/` | Веб/PWA/WebView интерфейс (VPN-контроллер, мессенджер, WebRTC, эфиры). |
| `android-port/` | Нативный слой Android (`VpnService`, JNI-обвязка, R8/ProGuard-правила, верификатор APK, скрипты сборки). |
| `sln3-core/` | Транспортное ядро SLN-3 на C++20 (клиент, сервер `exit`/`bridge`, NDK-сборка `libsln3.so`, unit-тесты). |
| `cpp20-core/` | Автономный релей на чистом C++20 без внешних зависимостей (хеширование контактов, очереди сообщений, JNI/C ABI, тесты). |
| `.github/workflows/` | CI-пайплайн (`android-release.yml`): проверка типов, сборка фронта, синтаксис скриптов, контроль секретов в git, C++ тесты. |

---

## Статус компонентов

| Область | Реализовано в коде | Ограничения / в работе |
| --- | --- | --- |
| Транспорт `SLN-3` (C++20) | Рукопожатие, роуминг Wi-Fi↔LTE, anti-replay, `TURN`-инкапсуляция, non-blocking TCP `connect()` в Split-16K, модульные тесты. | Независимый криптоаудит, fuzzing парсера и интеграция `liboqs` (`ML-KEM`) по умолчанию. |
| Android Release | Подпись внешним keystore вне git, R8 full mode, `shrinkResources`, multi-dex верификация (`verify_apk.sh`). | Gradle-проект вынесен отдельно; полная облачная tag-сборка требует его импорта или `vars.ANDROID_APP_DIR`. |
| Сетевая безопасность | Контроль отсутствия `.jks` / `.keystore` / `.env` в CI, split-tunneling, Kill Switch, слепой поиск контактов (`SHA-256`). | Полный переход клиент↔релей на TLS 1.3 + SPKI pinning и удаление cleartext-фолбеков. |
| Мессенджер и звонки | Личные/групповые чаты, файлы, голосования, WebRTC-звонки, браузерный вход по `?call=NGR-XXXX`, WHEP/HLS эфиры. | Сквозное шифрование сообщений (E2EE) и единый production-релей (сведение `server_messenger.py` и `cpp20-core/`). |

---

## Сборка и проверка

### Веб-клиент

```bash
npm install
npm run lint     # tsc --noEmit
npm run build    # production-сборка в dist/
npm run dev      # локальный dev-сервер (:3000)
```

### Транспортное ядро `sln3-core` (C++20)

Зависимости: `cmake`, `g++` (C++20), `libssl-dev`.

```bash
cmake -S sln3-core -B /tmp/sln3-build -DCMAKE_BUILD_TYPE=Release
cmake --build /tmp/sln3-build --parallel
ctest --test-dir /tmp/sln3-build --output-on-failure
```

### Автономный релей `cpp20-core` (C++20, zero external deps)

```bash
cmake -S cpp20-core -B /tmp/cpp20-build -DCMAKE_BUILD_TYPE=Release
cmake --build /tmp/cpp20-build --parallel
ctest --test-dir /tmp/cpp20-build --output-on-failure
```

### Локальный прогон проверок CI

```bash
bash android-port/check_ci_local.sh
```

### Подпись Android Release APK

Секреты подписи никогда не хранятся в репозитории. В CI передаются через GitHub Secrets (`PILIGRIM_KEYSTORE_B64`, `PILIGRIM_KEYSTORE_PASSWORD`, `PILIGRIM_KEY_ALIAS`, `PILIGRIM_KEY_PASSWORD`), локально — через переменные окружения `PILIGRIM_KEYSTORE_PROPS` / `PILIGRIM_KEYSTORE_PATH`.

---

## Конфигурация

Шаблон переменных окружения — [`.env.example`](.env.example).

| Переменная | Назначение |
| --- | --- |
| `RELAY_UPSTREAM_URL` | URL внешнего HTTPS-релея мессенджера (при отсутствии Express-сервер поднимает локальный `/relay`). |
| `TURN_URLS` / `TURN_USER` / `TURN_PASS` | TURN-сервер для WebRTC-звонков между NAT/LTE. |

---

## Политика безопасности

- Файлы ключей (`*.jks`, `*.keystore`, `keystore.properties`) и секреты окружения (`.env*`) исключены через `.gitignore` и проверяются шагом CI на каждый `push` / `pull_request`.
- Отчёты об уязвимостях и предложения по аудиту направлять напрямую: `vselin662@gmail.com` или Telegram [`@Selin777ru`](https://t.me/Selin777ru).
