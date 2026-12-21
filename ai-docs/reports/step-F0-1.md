# Отчёт · Шаг Ф0-1 · 2026-12-21 07:51 UTC
СТАТУС: BLOCKED
СДЕЛАНО: создан многодексовый верификатор `android-port/verify_apk.sh` (проверяет все `classes*.dex`, `lib/*.so`, подпись через `apksigner` и блокирует публикацию при отсутствии `MainActivity`/`Sln1VpnService`); встроен fail-fast вызов `verify_apk.sh` в `android-port/publish_apk.sh`; добавлена диагностика `settings.gradle*`, проверка исходников и явный вызов `:app:assembleDebug` + `verify_apk.sh` в `android-port/install_on_vps.sh`; подготовлен артефакт промта П-01 (`ai-docs/evidence/step-F0-1-plan.md`).
ПРОВЕРКА: `bash -n` для `verify_apk.sh`, `install_on_vps.sh`, `publish_apk.sh` → `OK`; отрицательный тест отсутствующего APK → `exit_code=2`; синтетический multi-dex тест (классы в `classes2.dex`) → `PASS`, `exit_code=0`; тест пустого dex → `FAIL`, `exit_code=1`. Доказательство: `ai-docs/evidence/step-F0-1-check.txt`. Проверка реального `/var/www/piligrim-dl/piligrim.apk` не выполнена — в среде нет Android SDK и доступа к VPS (`ISSUE-005`).
АРТЕФАКТЫ: `android-port/verify_apk.sh`, `android-port/install_on_vps.sh`, `android-port/publish_apk.sh`, `ai-docs/evidence/step-F0-1-plan.md`, `ai-docs/evidence/step-F0-1-check.txt`, `ai-docs/reports/step-F0-1.md`
КОММИТ: создаётся в ветке `ai/upgrade` (точный хеш указан в сообщении чата и `git log -1`).
РИСКИ: без фактического вывода `verify_apk.sh` с VPS наличие `MainActivity` и `Sln1VpnService` в боевом APK не подтверждено (`ISSUE-005`); `install_on_vps.sh` по-прежнему собирает `debug` (перевод на `release` + `R8` запланирован шагами `Ф0-2` и `Ф0-3`).
ВОПРОС: какую проверку выполните на VPS (или дать сразу команду на шаг `Ф0-2`)? а) `bash android-port/verify_apk.sh /var/www/piligrim-dl/piligrim.apk` (проверить текущий APK); б) `bash android-port/publish_apk.sh /root/piligrim-app-v2` (пересобрать с фиксом загрузки фото и сразу проверить dex); в) приступить к подготовке `Ф0-2` (релизная подпись `piligrim-release.jks`) параллельно до получения вывода VPS.

---
# Отчёт · Шаг Ф0-1 (закрытие) · 2026-12-21 08:02 UTC
СТАТУС: DONE
СДЕЛАНО: зафиксированы фактические данные VPS (`evidence/step-F0-1-vps.txt`); подтверждена целостность `settings.gradle`, `app/build.gradle` и 5 исходников `com/piligrim/vpn/*.kt`; подтверждено наличие всех 5 классов в `classes3.dex` боевого APK `/var/www/piligrim-dl/piligrim.apk`; закрыт `ISSUE-005`; попутные находки (`ISSUE-006`) вынесены в `Ф0-2`, `Ф0-3`, `Ф1-7`.
ПРОВЕРКА: скриншоты проверки всех `classes*.dex` на VPS (доказательство: `ai-docs/evidence/step-F0-1-vps.txt`) → `classes.dex` (2309076 B): `[]`; `classes2.dex` (1644 B): `[]`; `classes3.dex` (48944 B): `['MainActivity', 'Sln1VpnService', 'Sln1Core', 'Sln2Core', 'Sln3Core']`.
АРТЕФАКТЫ: `ai-docs/evidence/step-F0-1-vps.txt`, `ai-docs/TASKS.md`, `ai-docs/JOURNAL.md`, `ai-docs/ISSUES.md`, `ai-docs/reports/step-F0-1.md`
КОММИТ: создаётся в ветке `ai/upgrade` (точный хеш указан в сообщении чата и `git log -1`).
РИСКИ: текущий APK подписан `Android Debug` (`signingConfigs.release` отсутствует в `app/build.gradle`), нет `shrinkResources true` и дублируется блок `compileOptions`; на VPS 149 обновлений (64 security).
ВОПРОС: переходим к шагу `Ф0-2` (генерация `piligrim-release.jks` вне репо + `signingConfigs.release` + релизная сборка в скриптах)? а) да, `ВЫПОЛНЯЙ ШАГ Ф0-2`; б) сначала переустановить debug-APK с фиксом загрузки фото.

