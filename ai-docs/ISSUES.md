# ISSUES — реестр проблем, блокеров, инцидентов

## ISSUE-001 · 2026-12-21 · ОТКРЫТ
- Шаг: 0.0
- Тип: расхождение учёта
- Суть: в Директиве (п. 4, 5.4) указано 24 шага дорожной карты, фактически в таблицах 20–24 мануала v1.0 (гл. 5) 29 шагов (`Ф0`: 5, `Ф1`: 8, `Ф2`: 7, `Ф3`: 5, `Ф4`: 4).
- Попытки: не применимо (документарное расхождение).
- Доказательство: `Piligrim_Директива_AI-агенту.pdf` (стр. 7, 10) и `Piligrim_Мануал_улучшения (1).pdf` (стр. 18–20).
- Вопрос оператору: подтвердить ведение всех 29 шагов из мануала — а) оставить 29 шагов; б) указать 5 шагов для перевода в `CANCELLED`.
- Решение: ожидает подтверждения оператора (в `TASKS.md` временно внесены все 29 шагов, см. `DEC-002`).
- Статус: ОТКРЫТ

## ISSUE-002 · 2026-12-21 · ОТКРЫТ
- Шаг: 0.0
- Тип: блокер среды
- Суть: исходная рабочая директория не являлась git-репозиторием и не имеет подключённого удалённого `origin`.
- Попытки: не применимо (инициализация локального репозитория выполнена на шаге 0.0, см. `DEC-001`).
- Доказательство: `evidence/step-0.0-audit.txt`.
- Вопрос оператору: а) продолжать коммитить в локальную ветку `ai/upgrade`; б) подключить удалённый GitHub/GitLab remote для push и CI/CD (потребуется для шага `Ф0-4`).
- Решение: ожидает решения оператора при переходе к шагу `Ф0-4`.
- Статус: ОТКРЫТ

## ISSUE-003 · 2026-12-21 · ОТКРЫТ
- Шаг: 0.0
- Тип: блокер среды
- Суть: Android Gradle-проект (`settings.gradle`, `build.gradle`, `AndroidManifest.xml`, `proguard-rules.pro`) отсутствует в этом репозитории и располагается отдельно на VPS (`/root/piligrim-app-v2`, ссылка в `android-port/install_on_vps.sh:5`).
- Попытки: не применимо (выявлено при аудите шага 0.0).
- Доказательство: `evidence/step-0.0-audit.txt`.
- Вопрос оператору: к шагу `Ф0-1` выбрать — а) перенести/скопировать Gradle-проект (без keystore) в репозиторий; б) формировать патчи и инструкции для VPS-директории `/root/piligrim-app-v2`.
- Решение: выбрано б) — готовить скрипты, патчи и инструкции в репозитории для применения через `git pull` на VPS (см. `DEC-003`).
- Статус: ЗАКРЫТ (2026-12-21, оператором)

## ISSUE-004 · 2026-12-21 · ОТКРЫТ
- Шаг: 0.0
- Тип: находка аудита безопасности (базовое состояние)
- Суть: при статическом аудите подтверждены: (1) голый IP `37.18.102.64` / cleartext HTTP в 14 файлах (27 совпадений); (2) инъекция `android:usesCleartextTraffic="true"` в `android-port/install_on_vps.sh:60-61`; (3) `MIXED_CONTENT_ALWAYS_ALLOW` в `android-port/MainActivity.kt:186`; (4) сборка `assembleDebug` вместо `assembleRelease` в `android-port/install_on_vps.sh:93`; (5) условная компиляция постквантового режима `SLN3_HAS_LIBOQS` в `sln3-core/CMakeLists.txt:38`. Секреты, приватные ключи и файлы `.jks`/`.keystore` в репозитории не обнаружены.
- Попытки: не применимо (исправления запланированы шагами Ф0-2, Ф0-3, Ф1-1, Ф1-2, Ф1-6, Ф2-3).
- Доказательство: `evidence/step-0.0-audit.txt`.
- Вопрос оператору: не требуется (закрывается по мере выполнения профильных шагов дорожной карты).
- Решение: отслеживается в дорожной карте `TASKS.md`.
- Статус: ОТКРЫТ

## ISSUE-005 · 2026-12-21 · ОТКРЫТ
- Шаг: Ф0-1
- Тип: блокер приёмки (требуется проверка на VPS)
- Суть: в контейнере отсутствуют Android SDK (`dexdump`, `apksigner`), проект `/root/piligrim-app-v2` и собранный APK `/var/www/piligrim-dl/piligrim.apk`, поэтому критерий приёмки Ф0-1 (`dex содержит com.piligrim.vpn.*`) не может быть подтверждён локально.
- Попытки: 1) проверен синтаксис и логика `android-port/verify_apk.sh` на синтетических multi-dex и empty-dex архивах (`PASS`/`FAIL` с кодами `0`/`1`, вывод: `evidence/step-F0-1-check.txt`).
- Доказательство: `evidence/step-F0-1-plan.md`, `evidence/step-F0-1-check.txt`.
- Вопрос оператору: после `git pull` на VPS выполнить проверку APK и прислать вывод — а) `bash android-port/verify_apk.sh /var/www/piligrim-dl/piligrim.apk` (быстрая проверка текущего APK); б) `bash android-port/publish_apk.sh /root/piligrim-app-v2` (пересборка с фиксом `onShowFileChooser` + проверка `dex`).
- Решение: подтверждено скриншотами VPS — все 5 классов (`MainActivity`, `Sln1VpnService`, `Sln1Core`, `Sln2Core`, `Sln3Core`) находятся в `classes3.dex` боевого APK (`evidence/step-F0-1-vps.txt`). Находка № 1 внешнего аудита — ложноположительная.
- Статус: ЗАКРЫТ (2026-12-21, доказательство VPS)

## ISSUE-006 · 2026-12-21 · ОТКРЫТ
- Шаг: Ф0-1 (наблюдение при аудите VPS)
- Тип: находка инфраструктуры / конфигурации сборки
- Суть: (1) на VPS 149 ожидающих обновлений Ubuntu 22.04.5 LTS (64 security) и требуется перезагрузка системы (к `Ф1-7`); (2) в `/root/piligrim-app-v2/app/build.gradle` отсутствует `signingConfigs.release`, отсутствует `shrinkResources true` и продублирован блок `compileOptions` (к `Ф0-2` и `Ф0-3`).
- Попытки: не применимо (зафиксировано попутно по п. 4.3 Директивы).
- Доказательство: `evidence/step-F0-1-vps.txt`.
- Вопрос оператору: не требуется (закрывается в шагах `Ф0-2`, `Ф0-3`, `Ф1-7`).
- Решение: отслеживается в дорожной карте.
- Статус: ОТКРЫТ

## ISSUE-007 · 2026-12-21 · ОТКРЫТ
- Шаг: Ф0-2
- Тип: блокер приёмки (требуется выполнение на VPS)
- Суть: генерация боевого `/root/.piligrim-keys/piligrim-release.jks` (вне репозитория), применение `apply_release_signing.py` и проверка подписи `apksigner verify` выполняются только на VPS; кроме того, для безопасного запуска `assembleRelease` нужно предварительно проверить существующий `/root/piligrim-app-v2/app/proguard-rules.pro` (шаг `Ф0-3`), так как `minifyEnabled true` уже включён в `app/build.gradle`.
- Попытки: 1) локально проверены синтаксис, `.gitignore`, идемпотентность патчера и отказ `verify_apk.sh --require-release` при отсутствии `apksigner` (`evidence/step-F0-2-check.txt`).
- Доказательство: `evidence/step-F0-2-check.txt`, `evidence/step-F0-2-backup-guide.md`.
- Вопрос оператору: выполнить на VPS генерацию ключа, патч `app/build.gradle` и вывести содержимое `proguard-rules.pro` (без публикации release APK до `Ф0-3`) и прислать скрин вывода.
- Решение: подтверждено скриншотом VPS — `app-release.apk` подписан `CN=Piligrim, O=Piligrim, L=Moscow, C=RU` (SHA-256 `fb408788b157132d176c344930bbc0d6b3c3d7a494a16b97bc98fd6b49c896ec`, `evidence/step-F0-2-vps.txt`).
- Статус: ЗАКРЫТ (2026-12-21, доказательство VPS)

## ISSUE-008 · 2026-12-21 · ОТКРЫТ
- Шаг: Ф0-3
- Тип: блокер приёмки (проверка R8/dexdump на VPS)
- Суть: `:app:assembleRelease` и подпись прошли успешно, но `verify_apk.sh` сообщил `MISSING` для 5 классов `Lcom/piligrim/vpn/*;` в единственном `classes.dex`. Требуется проверить реальный вывод `dexdump`, `mapping.txt` и `app/proguard-rules.pro` на VPS.
- Попытки: [1] сборка release с R8 выполнена (`evidence/step-F0-2-vps.txt`), `verify_apk.sh` вернул `FAIL`.
- Доказательство: `evidence/step-F0-2-vps.txt`, `Screenshot_20261221-133315_76b3eb20.png`.
- Вопрос оператору: выполнить диагностику `dexdump` и `mapping.txt` на VPS и прислать скрин вывода.
- Решение: подтверждено прямым выводом `dexdump 34.0.0` и `mapping.txt` — все 7 обязательных классов (`MainActivity`, `MainActivity$Bridge`, `MainActivity$MessengerBridge`, `Sln1Core`, `Sln1VpnService`, `Sln2Core`, `Sln3Core`) сохранены, остальные обфусцированы R8 full mode (`a`…`h`). `verify_apk.sh` поправлен (`evidence/step-F0-3-vps.txt`).
- Статус: ЗАКРЫТ (2026-12-21, доказательство VPS)

## ISSUE-009 · 2026-12-21 · ОТКРЫТ
- Шаг: Ф0-3
- Тип: ошибка сборки (offline-кэш Gradle)
- Суть: при запуске `:app:assembleRelease --offline` задача `:app:lintVitalAnalyzeRelease` завершилась ошибкой из-за отсутствия в `/root/.gradle` зависимостей `org.codehaus.groovy:groovy:3.0.10` и `org.apache.httpcomponents:httpclient:4.5.6`. Отключать линтер запрещено (п. 4.5, 8.2 Директивы). Попутно отмечены 2 warning: `-Xopt-in` и `onBackPressed()`.
- Попытки: [1] `--offline` → сбой `lintVitalAnalyzeRelease`; [2] `--init-script /tmp/maven-mirror.gradle` (официальное зеркало Google Maven Central) → `:app:assembleRelease` собрал `app-release.apk` полностью с включённым линтером.
- Доказательство: `evidence/step-F0-2-vps.txt`.
- Вопрос оператору: не требуется.
- Решение: решено через зеркало Google `https://maven-central.storage-download.googleapis.com/maven2/` без отключения проверок.
- Статус: ЗАКРЫТ (2026-12-21, доказательство VPS)





