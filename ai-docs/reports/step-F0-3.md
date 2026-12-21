# Отчёт · Шаг Ф0-3 · 2026-12-21 08:10 UTC
СТАТУС: BLOCKED
СДЕЛАНО: подтверждены инструменты VPS (`keytool`, `openssl`, `build-tools/34.0.0/apksigner`, `dexdump`), выявлено отсутствие `proguard-rules.pro` и пустой `gradle.properties`; создан `android-port/proguard-rules.pro` (keep-правила для `MainActivity`, `Sln1VpnService`, `@JavascriptInterface`-мостов, `Sln1/2/3Core` и `native <methods>` с сохранением обфускации/сжатия); создан идемпотентный `android-port/apply_r8_config.py` (`shrinkResources true`, удаление дубля `compileOptions`, `android.enableR8.fullMode=true`); обновлён `android-port/install_on_vps.sh` для применения R8/ProGuard при `--release`.
ПРОВЕРКА: `bash -n` (`OK`); `py_compile` (`OK`); цепочка `apply_r8_config.py` (×2, идемпотентно) + `apply_release_signing.py` на копии реального VPS `app/build.gradle` → `compileOptions=1`, `shrinkResources=true`, `minifyEnabled=true`, `R8.fullMode=true`, скобки сбалансированы; проверка `proguard-rules.pro` → все нужные keep-токены есть, запрещённых флагов отключения обфускации нет. Доказательство: `ai-docs/evidence/step-F0-3-check.txt`. Боевая сборка `:app:assembleRelease` и тест JNI на телефоне не выполнены (`ISSUE-008`).
АРТЕФАКТЫ: `android-port/proguard-rules.pro`, `android-port/apply_r8_config.py`, `android-port/install_on_vps.sh`, `ai-docs/evidence/step-F0-3-check.txt`, `ai-docs/reports/step-F0-3.md`
КОММИТ: создаётся в ветке `ai/upgrade` (точный хеш указан в сообщении чата и `git log -1`).
РИСКИ: переход с debug-подписи на release-подпись потребует один раз удалить старый debug-APK на телефоне перед установкой первого подписанного release-APK; дальнейшие релизные обновления будут ставиться поверх штатно.
ВОПРОС: готовы к первому подписанному release-прогону на VPS (закрывает сразу `Ф0-2` и `Ф0-3`)? а) да, запушу ветку `ai/upgrade` на VPS, сгенерирую ключ и запущу `publish_apk.sh /root/piligrim-app-v2 --release`; б) сначала сделать тестовую сборку `install_on_vps.sh /root/piligrim-app-v2 --rebuild --release` без замены `/var/www/piligrim-dl/piligrim.apk`.

---
# Отчёт · Шаг Ф0-3 (закрытие) · 2026-12-21 10:45 UTC
СТАТУС: DONE
СДЕЛАНО: подтверждены сохранность всех 7 обязательных классов (`MainActivity`, `MainActivity$Bridge`, `MainActivity$MessengerBridge`, `Sln1Core`, `Sln1VpnService`, `Sln2Core`, `Sln3Core`) и обфускация R8 full mode (`a`…`h`) в `app-release.apk`; обновлён `android-port/verify_apk.sh`; закрыт `ISSUE-008`.
ПРОВЕРКА: скриншоты `dexdump 34.0.0` и `mapping.txt` (доказательство: `ai-docs/evidence/step-F0-3-vps.txt`).
АРТЕФАКТЫ: `ai-docs/evidence/step-F0-3-vps.txt`, `android-port/verify_apk.sh`, `ai-docs/TASKS.md`, `ai-docs/JOURNAL.md`, `ai-docs/ISSUES.md`, `ai-docs/reports/step-F0-3.md`
КОММИТ: локальный `.git` отсутствует после перезапуска контейнера (история на GitHub / `/opt/pilgrim777`).
РИСКИ: при переходе с debug на release один раз удалить старую версию с телефона; сделать офлайн-бэкап `/root/.piligrim-keys/`.
ВОПРОС: публикуем подписанный release-APK на сайт и переходим к **Ф0-4** (CI/CD)? а) да, опубликовать сейчас и выполнить `ВЫПОЛНЯЙ ШАГ Ф0-4`; б) сначала протестировать на одном телефоне до замены `/var/www/piligrim-dl/piligrim.apk`.

