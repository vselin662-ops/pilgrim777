# JOURNAL — хронологический журнал работ

## 2026-12-21 07:45 UTC · Шаг 0.0 · Инициализация /ai-docs/, аудит, ветка ai/upgrade
- Статус: DONE
- Что сделано: выполнен аудит структуры рабочей директории, файлов сборки, эндпоинтов и проверка отсутствия секретов без изменения кода приложения; создана папка `/ai-docs/` (6 обязательных элементов по п. 5.2 Директивы); заполнена таблица `TASKS.md` всеми 29 шагами из гл. 5 мануала; зафиксированы расхождения и ограничения среды в `ISSUES.md` и `DECISIONS.md`; инициализирован локальный git-репозиторий с базовой веткой `main` и рабочей веткой `ai/upgrade`.
- Проверка: аудит структуры, cleartext-эндпоинтов, keystore/Gradle-файлов и шаблонов секретов (вывод: `evidence/step-0.0-audit.txt`); секреты и файлы ключей в репозитории не обнаружены.
- Артефакты: `ai-docs/TASKS.md`, `ai-docs/JOURNAL.md`, `ai-docs/DECISIONS.md`, `ai-docs/ISSUES.md`, `ai-docs/reports/step-0.0.md`, `ai-docs/evidence/step-0.0-audit.txt`
- Коммит: фиксируется в ветке `ai/upgrade` по факту коммита шага 0.0 (хеш указан в `git log -1`).
- Риски: (1) Android Gradle-проект (`settings.gradle`, `build.gradle`, `AndroidManifest.xml`, `proguard-rules.pro`) отсутствует в этом репозитории и находится на VPS (`/root/piligrim-app-v2`); (2) локальный git-репозиторий не подключён к удалённому remote; (3) расхождение числа шагов (24 в Директиве vs 29 в мануале).

## 2026-12-21 07:51 UTC · Шаг Ф0-1 · Восстановление и верификация сборки Android (П-01)
- Статус: BLOCKED
- Что сделано: добавлен многодексовый верификатор `android-port/verify_apk.sh` (проверяет все `classes*.dex`, нативные `lib/*.so`, подпись через `apksigner` и блокирует пустой APK кодом выхода 1); подключён fail-fast гейт в `android-port/publish_apk.sh`; добавлена диагностика `settings.gradle*` и проверка наличия `MainActivity.kt` / `Sln1VpnService.kt` с вызовом `:app:assembleDebug` и `verify_apk.sh` в `android-port/install_on_vps.sh`; составлен план диагностики по промту П-01 (`evidence/step-F0-1-plan.md`).
- Проверка: `bash -n` для 3 скриптов (`OK`); тест отсутствующего APK (`exit_code=2`); синтетический multidex-тест с классами в `classes2.dex` (`PASS`, `exit_code=0`); тест пустого dex (`FAIL`, `exit_code=1`). Вывод: `evidence/step-F0-1-check.txt`. Реальная проверка `/var/www/piligrim-dl/piligrim.apk` на VPS не выполнена — среда не содержит Android SDK и VPS-артефакт (см. `ISSUE-005`).
- Артефакты: `android-port/verify_apk.sh`, `android-port/install_on_vps.sh`, `android-port/publish_apk.sh`, `ai-docs/evidence/step-F0-1-plan.md`, `ai-docs/evidence/step-F0-1-check.txt`, `ai-docs/reports/step-F0-1.md`
- Коммит: фиксируется в ветке `ai/upgrade` (`git log -1`).
- Риски: до получения фактического вывода `verify_apk.sh` с VPS нельзя считать наличие `MainActivity` и `Sln1VpnService` в боевом APK подтверждённым (`ISSUE-005`).

## 2026-12-21 08:02 UTC · Шаг Ф0-1 (закрытие) · Подтверждение классов в classes3.dex
- Статус: DONE
- Что сделано: зафиксирован фактический вывод VPS из скриншотов оператора (`evidence/step-F0-1-vps.txt`); подтверждено, что `settings.gradle:5` содержит `include ':app'`, `app/build.gradle` настроен с `org.jetbrains.kotlin.android` и `minifyEnabled true`, а все 5 классов приложения (`MainActivity`, `Sln1VpnService`, `Sln1Core`, `Sln2Core`, `Sln3Core`) реально присутствуют в `classes3.dex` боевого APK; закрыт `ISSUE-005`.
- Проверка: проверка всех `classes*.dex` в `/var/www/piligrim-dl/piligrim.apk` (вывод: `evidence/step-F0-1-vps.txt`) — `classes3.dex` (48944 bytes) содержит все 5 классов; присутствуют `libsln1.so`, `libsln2.so`, `libsln3.so` (arm64-v8a), `libsln3.so` (armeabi-v7a, x86_64), `libc++_shared.so`. Находка № 1 внешнего аудита опровергнута как ложноположительная (анализатор смотрел только `classes.dex`).
- Артефакты: `ai-docs/evidence/step-F0-1-vps.txt`, `ai-docs/TASKS.md`, `ai-docs/ISSUES.md`, `ai-docs/reports/step-F0-1.md`
- Коммит: фиксируется в ветке `ai/upgrade` (`git log -1`).
- Риски: (1) текущий APK собран в `debug` без `signingConfigs.release` (закрывается в `Ф0-2`); (2) в `app/build.gradle` отсутствует `shrinkResources` и есть дубль блока `compileOptions` (закрывается в `Ф0-3`); (3) на VPS 149 обновлений (64 security) и требуется перезагрузка (переносится в `Ф1-7`).

## 2026-12-21 08:05 UTC · Шаг Ф0-2 · Релизный keystore и подпись сборки (П-02)
- Статус: BLOCKED
- Что сделано: создан генератор внешнего релизного ключа `android-port/setup_release_keystore.sh` (RSA-4096 PKCS12, 9125 дней, каталог `/root/.piligrim-keys/` с правами `700`/`600`, без перезаписи существующего ключа и без вывода паролей); создан идемпотентный патчер `android-port/apply_release_signing.py` (подхватывает `/root/.piligrim-keys/keystore.properties` или env-переменные CI, включает V1/V2/V3 подпись, падает при отсутствии ключа в `assembleRelease`); добавлен флаг `--require-release` в `verify_apk.sh` и `--release` в `install_on_vps.sh`/`publish_apk.sh`; добавлены `*.jks`, `*.keystore`, `keystore.properties` в `.gitignore`; подготовлена инструкция офлайн-бэкапа (`evidence/step-F0-2-backup-guide.md`).
- Проверка: `bash -n` для 4 скриптов (`OK`); `py_compile` для `apply_release_signing.py` (`OK`); `git check-ignore -v` подтвердил игнорирование `.jks`/`.keystore`/`keystore.properties`; тест патчера на копии `app/build.gradle` — 1 бэкап, повторный запуск идемпотентен; `verify_apk.sh --require-release` без `apksigner` возвращает `exit_code=4`. Вывод: `evidence/step-F0-2-check.txt`. Генерация боевого `piligrim-release.jks` и `apksigner verify` требуют запуска на VPS (`ISSUE-007`).
- Артефакты: `android-port/setup_release_keystore.sh`, `android-port/apply_release_signing.py`, `android-port/verify_apk.sh`, `android-port/install_on_vps.sh`, `android-port/publish_apk.sh`, `.gitignore`, `ai-docs/evidence/step-F0-2-backup-guide.md`, `ai-docs/evidence/step-F0-2-check.txt`, `ai-docs/reports/step-F0-2.md`
- Коммит: фиксируется в ветке `ai/upgrade` (`git log -1`).
- Риски: до выполнения шага `Ф0-3` (проверка `proguard-rules.pro` и R8) запускать публикацию `assembleRelease` для пользователей рано — `minifyEnabled true` уже включён в `build.gradle` и может вырезать `@JavascriptInterface`/JNI-методы, если правил в текущем `proguard-rules.pro` недостаточно.

## 2026-12-21 08:10 UTC · Шаг Ф0-3 · R8 full mode + ProGuard-правила для JNI (П-02)
- Статус: BLOCKED
- Что сделано: по скриншоту VPS подтверждено наличие `/usr/bin/keytool`, `/usr/bin/openssl`, `/opt/android-sdk/build-tools/34.0.0/apksigner` и `dexdump`, отсутствие `/root/.piligrim-keys`, отсутствие `/root/piligrim-app-v2/app/proguard-rules.pro` и пустой `gradle.properties`; создан `android-port/proguard-rules.pro` (сохраняет `MainActivity`, `Sln1VpnService`, `@JavascriptInterface`-мосты `Bridge`/`MessengerBridge`, JNI-классы `Sln1Core`/`Sln2Core`/`Sln3Core` и `native <methods>`, с включённым сжатием и обфускацией); создан идемпотентный патчер `android-port/apply_r8_config.py` (`shrinkResources true`, удаление дубля `compileOptions`, `android.enableR8.fullMode=true`); в `install_on_vps.sh` добавлены копирование `proguard-rules.pro` и вызов `apply_r8_config.py` в режиме `--release`.
- Проверка: `bash -n` (`OK`); `py_compile` (`OK`); цепочка `apply_r8_config.py` (×2, идемпотентно) + `apply_release_signing.py` на точной копии VPS `app/build.gradle` → `compileOptions=1`, `shrinkResources=true`, `minifyEnabled=true`, `R8.fullMode=true`, баланс фигурных скобок соблюдён; проверка `proguard-rules.pro` → все нужные keep-правила на месте, запрещённых флагов отключения обфускации нет. Вывод: `evidence/step-F0-3-check.txt`. Боевая сборка `:app:assembleRelease` и тест JNI на телефоне не выполнены (`ISSUE-008`).
- Артефакты: `android-port/proguard-rules.pro`, `android-port/apply_r8_config.py`, `android-port/install_on_vps.sh`, `ai-docs/evidence/step-F0-3-check.txt`, `ai-docs/reports/step-F0-3.md`
- Коммит: фиксируется в ветке `ai/upgrade` (`git log -1`).
- Риски: первый релизный APK имеет другую подпись (release вместо debug) — поверх старого debug-APK Android не обновит его без удаления старой версии (обязательно предупредить пользователей).

## 2026-12-21 10:02 UTC · Шаг Ф0-2/Ф0-3 (попытка 1 на VPS) · Нехватка offline-кэша для lintVitalAnalyzeRelease
- Статус: BLOCKED
- Что сделано: подтверждён путь репозитория на VPS (`/opt/piligrim777`); скрипты `setup_release_keystore.sh`, `apply_r8_config.py`, `apply_release_signing.py` и компиляция Kotlin отработали (34/35 задач); зафиксирована ошибка `:app:lintVitalAnalyzeRelease` в режиме `--offline` (отсутствуют в кэше `groovy:3.0.10` и `httpclient:4.5.6`). Линтер НЕ отключается (п. 4.5 и 8.2 Директивы).
- Проверка: скриншот `Screenshot_20261221-120321_eb9ee913.png` (вывод: `evidence/step-F0-3-vps-attempt1.txt`).
- Артефакты: `ai-docs/evidence/step-F0-3-vps-attempt1.txt`, `ai-docs/ISSUES.md` (`ISSUE-009`)
- Коммит: фиксируется в ветке `ai/upgrade` (`git log -1`).
- Риски: если на VPS заблокирован доступ к `dl.google.com`/`repo.maven.apache.org`, потребуется настройка прокси или ручная загрузка 2 артефактов в `/root/.gradle`.

## 2026-12-21 10:34 UTC · Шаг Ф0-2 (закрытие) · Релизный APK собран и подписан
- Статус: DONE (Ф0-2), BLOCKED (Ф0-3 — проверка `classes.dex` через `dexdump`/`mapping.txt`)
- Что сделано: через официальное зеркало Google Maven Central (`maven-central.storage-download.googleapis.com`) успешно выполнена полная сборка `:app:assembleRelease` без отключения `lintVitalAnalyzeRelease`; проверена релизная подпись `apksigner verify` (DN `CN=Piligrim, O=Piligrim, L=Moscow, C=RU`, SHA-256 `fb408788b157132d176c344930bbc0d6b3c3d7a494a16b97bc98fd6b49c896ec`); закрыты `ISSUE-007` и `ISSUE-009`.
- Проверка: скриншот `Screenshot_20261221-133315_76b3eb20.png` (вывод: `evidence/step-F0-2-vps.txt`). Нативные `.so` (6 шт.) присутствуют. Для `Ф0-3` скрипт `verify_apk.sh` сообщил `MISSING` для 5 классов в единственном `classes.dex` — требуется прямая проверка `dexdump` и `mapping.txt`.
- Артефакты: `ai-docs/evidence/step-F0-2-vps.txt`, `ai-docs/TASKS.md`, `ai-docs/ISSUES.md`
- Коммит: локальный `.git` отсутствует после перезапуска контейнера (история ведётся на GitHub / `/opt/pilgrim777`).
- Риски: не публиковать `/root/piligrim-app-v2/app/build/outputs/apk/release/app-release.apk` до выяснения причины `MISSING` в `classes.dex` и прохождения `verify_apk.sh --require-release` с кодом 0.

## 2026-12-21 10:45 UTC · Шаг Ф0-3 (закрытие) · R8 full mode и JNI/JS-мосты подтверждены
- Статус: DONE
- Что сделано: прямой проверкой `dexdump 34.0.0` и `mapping.txt` подтверждено, что в `app-release.apk` (`classes.dex`, 1 файл) сохранены все 7 обязательных классов (`MainActivity`, `MainActivity$Bridge`, `MainActivity$MessengerBridge`, `Sln1Core`, `Sln1VpnService`, `Sln2Core`, `Sln3Core`), а вспомогательные классы обфусцированы R8 full mode (`a`…`h`); закрыт `ISSUE-008`; в `android-port/verify_apk.sh` исправлена гибкость шаблона `dexdump` и убрано глушение ошибок.
- Проверка: скриншоты `Screenshot_20261221-134213_3126ab42.png`, `Screenshot_20261221-134431_4f70d438.png` (вывод: `evidence/step-F0-3-vps.txt`).
- Артефакты: `ai-docs/evidence/step-F0-3-vps.txt`, `android-port/verify_apk.sh`, `ai-docs/TASKS.md`, `ai-docs/ISSUES.md`, `ai-docs/reports/step-F0-3.md`
- Коммит: локальный `.git` отсутствует после перезапуска контейнера (история на GitHub / `/opt/pilgrim777`).
- Риски: перед первой установкой release-APK поверх старого debug-APK на телефоне требуется один раз удалить старую версию; обязательно сделать офлайн-бэкап `/root/.piligrim-keys/`.

## 2026-12-21 19:56 UTC · Диагностика и починка VPN (SLN-2 / SLN-3) + Шаг Ф0-4 (CI/CD)
- Статус: `IN_PROGRESS` (Ф0-4 ожидает первого прогона GitHub Actions)
- Что сделано:
  - Исправлен баг в `android-port/MainActivity.kt`: ключ формата `id:64hex` теперь сохраняется одновременно в `KEY_PSK_SLN3` и `KEY_PSK_SLN2`. На VPS через полное зеркало Google Maven Central выполнена пересборка `:app:assembleRelease` (`BUILD SUCCESSFUL in 1m 15s`, `lintVitalAnalyzeRelease` пройден), APK опубликован в `/var/www/piligrim-dl/piligrim.apk` (`21M`, сертификат `CN=Piligrim`, SHA-256 `fb408788b157132d176c344930bbc0d6b3c3d7a494a16b97bc98fd6b49c896ec`).
  - Исправлен баг зависания в `sln3-core/src/sln3_jni.cpp`: блокирующий TCP `::connect()` в режиме Split-16K (`8444/tcp`) заменён на неблокирующий с таймаутом `2500 мс` и проверкой `SO_ERROR`.
  - Подтверждено на VPS (`Screenshot_20261221-225313_f111765f.png`): `sln2-gateway` (`active`, `443/udp`, `client001.key`/`client002.key`) и `sln3-v3` (`active`, `9443/udp`, `8444/tcp`) работают; в `ufw` открыты `9443/udp` и `8444/tcp` (IPv4/IPv6, `Screenshot_20261221-225539_501987ab.png`).
  - Добавлены файлы шага `Ф0-4`: `android-port/maven-mirror.gradle`, `android-port/check_ci_local.sh`, `.github/workflows/android-release.yml`; обновлён `android-port/install_on_vps.sh` (переход с `--offline` на `--init-script maven-mirror.gradle` в `--release`).
- Проверка: локально выполняются `bash android-port/check_ci_local.sh`, проверка YAML и `npm run lint` / `npm run build`.
- Артефакты: `.github/workflows/android-release.yml`, `android-port/maven-mirror.gradle`, `android-port/check_ci_local.sh`, `android-port/install_on_vps.sh`, `android-port/MainActivity.kt`, `sln3-core/src/sln3_jni.cpp`, `ai-docs/reports/step-F0-4.md`, `ai-docs/TASKS.md`
- Риски: (1) Android Gradle-проект (`/root/piligrim-app-v2`) по-прежнему находится вне git (`ISSUE-002`), поэтому job `android-release` падает fail-fast до переноса проекта в git или подключения self-hosted runner; (2) требуется фактический прогон GitHub Actions после push.

## 2026-12-21 21:03 UTC · Подтверждение работы на живом устройстве
- Статус: подтверждено оператором
- Факт: подписанный release APK установлен (`verify_apk.sh` исправлен от `SIGPIPE`/141, все 5 классов в `classes.dex` подтверждены скрином `Screenshot_20261221-232108_28afeeca.png`, `SLN-2: active`, `/support/chat` отвечает `{"ok": true}`); на телефоне **VPN подключается**, **Instagram летает**, **YouTube работает** (есть периодические подвисания — заберём в замер базы `Ф0-5` и тюнинг MTU/транспорта `Ф2-5`). Чат поддержки отвечает через статический FAQ (полноценный серверный ИИ отложен до `Ф1-1` / HTTPS по указанию оператора).









