# П-01 · План восстановления и верификации сборки Android (Шаг Ф0-1)
Дата (UTC): 2026-12-21
Источник: Мануал v1.0, гл. 7.1, промт П-01 (стр. 20); `android-port/install_on_vps.sh`, `android-port/publish_apk.sh`, `android-port/verify_apk.sh`.
Примечание: Gradle-проект `/root/piligrim-app-v2` и готовый APK `/var/www/piligrim-dl/piligrim.apk` находятся на VPS (см. `ISSUE-003`).

## 1. Причины, по которым классы модуля `:app` (`MainActivity`, `Sln1VpnService`) могут не обнаруживаться или не попадать в `dex`
1. **Ложное срабатывание multidex-анализатора**: в debug-сборке AGP 8.2.2 код разбивается на несколько `classes.dex`, `classes2.dex`, `classes3.dex`... Проверка только `classes.dex` пропускает классы приложения.
2. **`settings.gradle` / `settings.gradle.kts`**: модуль `:app` не включён в `include(":app")` либо путь `project(':app').projectDir` указывает на пустой каталог.
3. **`build.gradle` (`sourceSets`)**: `main.java.srcDirs` не включает `src/main/java` (где лежат Kotlin-исходники `com/piligrim/vpn/*.kt`) либо не подключён плагин `org.jetbrains.kotlin.android` (в результате `.kt`-файлы не компилируются).
4. **`buildTypes` / `flavors`**: для `debug` указан нестандартный `sourceSet`, пустой `applicationIdSuffix` конфликтует или `isMinifyEnabled = true` без keep-правил вырезает классы, вызываемые через рефлексию/манифест.
5. **`dependencies`**: отсутствует `org.jetbrains.kotlin:kotlin-stdlib` либо конфликт версий AGP 8.2.2 и Kotlin Gradle Plugin.
6. **`packagingOptions` / дубли классов**: исключение `exclude` в `packaging` либо дубли `com.piligrim.vpn.*` в `src/main/java` и `src/main/kotlin` с ошибкой слияния.
7. **Несоответствие `package` и `AndroidManifest.xml`**: в `MainActivity.kt` и `Sln1VpnService.kt` пакет — `com.piligrim.vpn`; если в `build.gradle` указан другой `namespace`, а в манифесте относительные имена (`.MainActivity`), регистрация компонентов ломается.

## 2. Пошаговые команды на VPS (проверка и восстановление)
Шаг А — проверка текущего APK без пересборки (отсечёт п. 1 — multidex):
```bash
cd /root/<папка-репозитория>
git pull
bash android-port/verify_apk.sh /var/www/piligrim-dl/piligrim.apk
```
Ожидаемый вывод: строки `OK      Lcom/piligrim/vpn/MainActivity; -> classes*.dex` и `OK      Lcom/piligrim/vpn/Sln1VpnService; -> classes*.dex`, финал `PASS: All required classes present in dex.`

Шаг Б — если в текущем APK классы отсутствуют, диагностика Gradle-проекта `/root/piligrim-app-v2`:
```bash
ls -la /root/piligrim-app-v2/settings.gradle* /root/piligrim-app-v2/app/build.gradle*
grep -nE 'include|kotlin|namespace|applicationId|sourceSets' /root/piligrim-app-v2/settings.gradle* /root/piligrim-app-v2/app/build.gradle*
ls -la /root/piligrim-app-v2/app/src/main/java/com/piligrim/vpn/
```
Ожидаемый вывод: присутствует `include ':app'`, плагин `kotlin.android`, `namespace 'com.piligrim.vpn'` и файлы `MainActivity.kt`, `Sln1VpnService.kt`, `Sln3Core.kt`.

Шаг В — пересборка и автоматическая публикация с проверкой `dex` (не опубликует битый APK):
```bash
bash android-port/publish_apk.sh /root/piligrim-app-v2
```
Ожидаемый вывод: `BUILD SUCCESSFUL` и `PASS: All required classes present in dex.` до переноса в `/var/www/piligrim-dl/piligrim.apk`.

Шаг Г — проверка на телефоне после установки через `adb` (при подключённом устройстве):
```bash
adb shell dumpsys package com.piligrim.vpn | grep -E 'versionName|versionCode|MainActivity|Sln1VpnService'
adb logcat -d | grep -E 'AndroidRuntime|ClassNotFoundException|com.piligrim.vpn' | tail -n 30
```
Ожидаемый вывод: компоненты `MainActivity` и `Sln1VpnService` зарегистрированы, `ClassNotFoundException` отсутствует.

## 3. Критерии приёмки шага Ф0-1
- `android-port/verify_apk.sh` завершается с кодом `0` и выводит `OK` для `MainActivity` и `Sln1VpnService` (а также `Sln1Core`, `Sln2Core`, `Sln3Core`).
- `adb shell dumpsys package com.piligrim.vpn` показывает установленные компоненты; приложение запускается без `ClassNotFoundException`.
- Вывод команды с VPS передаётся оператором и сохраняется в `ai-docs/evidence/step-F0-1-vps.txt`, после чего шаг `Ф0-1` переводится из `BLOCKED` в `DONE`.
