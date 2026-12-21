# Отчёт по шагу Ф0-4 (П-02): CI/CD, сборка, тесты и подпись из тега
Дата (UTC): 2026-12-21
Статус: `IN_PROGRESS` (ожидается первый прогон GitHub Actions после push и решение по размещению Gradle-проекта `ISSUE-002`)

## Что сделано
1. **`android-port/maven-mirror.gradle`** — закреплён рабочий init-скрипт перенаправления `repo.maven.apache.org` / `repo1.maven.org` на официальное зеркало Google Maven Central (`https://maven-central.storage-download.googleapis.com/maven2/`) во всех 4 точках (`pluginManagement`, `dependencyResolutionManagement`, `buildscript`, `project`). Подтверждён на VPS: `BUILD SUCCESSFUL in 1m 15s` вместе с `lintVitalAnalyzeRelease` (`Screenshot_20261221-224145_474547f7.png`).
2. **`android-port/install_on_vps.sh`** — в режиме `--release` заменён `--offline` на `--init-script "$UI_DIR/android-port/maven-mirror.gradle"`.
3. **`.github/workflows/android-release.yml`** — добавлен workflow GitHub Actions:
   - job `checks` (на каждый push/PR в `main`, `ai/upgrade`): `npm ci`, `npm run lint` (`tsc --noEmit`), `npm run build`, `bash -n`, `python3 -B -m py_compile`, проверка отсутствия `.jks`/`.keystore`/`keystore.properties`/`.env` в git, сборка и `ctest` для `sln3-core`.
   - job `android-release` (только на тег `v*` или ручной `workflow_dispatch`): проверяет наличие Gradle-проекта (fail-fast без ложного зелёного статуса при отсутствии `app/build.gradle`), проверяет обязательные Secrets (`PILIGRIM_KEYSTORE_B64`, `PILIGRIM_KEYSTORE_PASSWORD`, `PILIGRIM_KEY_ALIAS`, `PILIGRIM_KEY_PASSWORD`), декодирует keystore в `$RUNNER_TEMP` (`chmod 600`), запускает `apply_r8_config.py`, `apply_release_signing.py`, `:app:assembleRelease` с `maven-mirror.gradle`, `verify_apk.sh --require-release`, считает SHA-256 и удаляет временный ключ в `if: always()`.
4. **`android-port/check_ci_local.sh`** — локальный запуск проверок CI (shell/python/web/sln3-core).
5. **Сопутствующие фиксы VPN (подтверждены на VPS в тот же день):**
   - `android-port/MainActivity.kt`: ключ формата `id:64hex` теперь сохраняется и в `KEY_PSK_SLN3`, и в `KEY_PSK_SLN2` (release APK пересобран и опубликован на `/var/www/piligrim-dl/piligrim.apk`, `21M`, сертификат `CN=Piligrim`).
   - `sln3-core/src/sln3_jni.cpp`: блокирующий TCP `::connect()` в режиме Split-16K (порт `8444`) заменён на неблокирующий с таймаутом `2500 мс` и проверкой `SO_ERROR`.
   - VPS `ufw`: открыты `9443/udp` и `8444/tcp` (IPv4/IPv6) для активного `sln3-v3` (`Screenshot_20261221-225539_501987ab.png`).

## Что нужно от оператора для закрытия `Ф0-4` (`DONE`)
1. Нажать **Push changes to GitHub** в AI Studio (подтянуть новые файлы `.github/workflows/android-release.yml`, `android-port/maven-mirror.gradle`, `android-port/check_ci_local.sh`, `android-port/install_on_vps.sh`, `sln3-core/src/sln3_jni.cpp`, `ai-docs/*`).
2. Проверить вкладку **Actions** в GitHub (`vselin662-ops/pilgrim777`) — зелёный прогон job `checks`.
3. Для автоматической подписи из тега `v*`: добавить 4 Secrets в Settings → Secrets and variables → Actions и решить по `ISSUE-002` (перенести Gradle-проект `/root/piligrim-app-v2` в репозиторий либо подключить self-hosted runner на VPS).
