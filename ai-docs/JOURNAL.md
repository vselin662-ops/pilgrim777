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

