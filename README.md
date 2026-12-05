# PILGRIM & НА ГРАНИ

Защищённый VPN-туннель **PILGRIM** и мессенджер со звонками и стримами **«НА ГРАНИ»** с архитектурой на чистом **C++20**, Web/PWA-интерфейсом (React + Vite + TypeScript) и Android WebView/VpnService оболочкой.

## Структура репозитория

- `src/` — фронтенд-интерфейс (VPN-экран PILGRIM, мессенджер «НА ГРАНИ», видеозвонки WebRTC, стримы, единый тариф 400 ₽/мес, слепой поиск контактов по SHA-256 и гостевые звонки по ссылке `?call=NGR-XXXX`).
- `cpp20-core/` — ядро и релей-сервер на чистом **C++20** без внешних зависимостей:
  - `include/nagrani/contact_hasher.hpp`, `src/contact_hasher.cpp` — нормализация номеров, `@никнеймов`, чистая реализация NIST SHA-256 (`NGR_CONTACT_V1:<digits>`) с полным совпадением с браузером и генератор комнат `NGR-XXXX`.
  - `include/nagrani/relay_engine.hpp`, `src/relay_engine.cpp` — потокобезопасное (`std::shared_mutex`) ядро релея: поиск по `@handle`, слепое сопоставление хешей контактов (`/contacts/match`), очереди сообщений и контроль подписки **400 ₽/мес · до 3 устройств одного владельца**.
  - `include/nagrani/jni_bridge.hpp`, `src/jni_bridge.cpp` — C ABI и Android NDK JNI-обвязка.
  - `src/main_relay.cpp` — автономный POSIX HTTP/JSON релей-сервер (`std::jthread`) на порт `8095`.
  - `tests/core_tests.cpp` — модульные тесты C++20.
- `android-port/` — нативный Android (`MainActivity.kt`, `Sln1VpnService.kt`), скрипт установки и резервный Python-релей (`server_messenger.py`).
- `cpp20-core/github-ci-template.yml` — готовый шаблон GitHub Actions (после выгрузки в GitHub скопируйте в `.github/workflows/ci.yml` прямо в интерфейсе GitHub для автопроверки фронтенда и C++20 тестов).

## Сборка C++20 ядра и релей-сервера

```bash
cmake -S cpp20-core -B cpp20-core/build -DCMAKE_BUILD_TYPE=Release
cmake --build cpp20-core/build --parallel
ctest --test-dir cpp20-core/build --output-on-failure
```

Запуск C++20 релей-сервера (порт по умолчанию `8095`):

```bash
./cpp20-core/build/nagrani_relay 8095
```

Прямая компиляция через `g++` (без CMake):

```bash
g++ -std=c++20 -O2 -pthread -Icpp20-core/include \
  cpp20-core/src/contact_hasher.cpp \
  cpp20-core/src/relay_engine.cpp \
  cpp20-core/src/jni_bridge.cpp \
  cpp20-core/src/main_relay.cpp -o nagrani_relay
```

## Запуск фронтенда (Web / WebView)

```bash
npm install
npm run dev
```

Сборка production-пакета в `dist/` для выгрузки на сервер или в `android-port` (`assets/www`):

```bash
npm run lint
npm run build
```

## Приватность контактов и привлечение пользователей

1. **Вход без обязательного телефона и без SMS:** можно общаться по `@никнейму` и `Crypto ID`.
2. **Поиск знакомых вслепую (`SHA-256`):** если пользователь указывает телефон или проверяет контакты через телефонную книгу / `.vcf`, на устройстве вычисляется `SHA-256("NGR_CONTACT_V1:" + digits)`. Открытые номера не сохраняются и не передаются.
3. **Гостевой звонок по ссылке (`?call=NGR-XXXX`):** даже если друга ещё нет в приложении, он переходит по ссылке и отвечает в браузере без установки и регистрации.
4. **Единый тариф 400 ₽/мес:** VPN-доступ, звонки, видеосвязь, стримы и передача больших файлов/видео/музыки включены; до 3 личных устройств владельца (`kMaxOwnerDevices = 3`); виртуальная карта «НА ГРАНИ» и AI-колонка отмечены как функции на паузе.
