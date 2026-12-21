# TASKS — дорожная карта (29 шагов; источник: мануал v1.0, гл. 5, табл. 20–24)
# Примечание: в Директиве (п. 4, 5.4) указано 24 шага; расхождение зафиксировано в ai-docs/ISSUES.md (ISSUE-001).
# Статусы — только из п. 7.3 Директивы: WAITING | IN_PROGRESS | DONE | BLOCKED | CANCELLED.

| Шаг | Фаза | Задача | Промт | Статус | Дата | Артефакт |
|---|---|---|---|---|---|---|
| 0.0 | — | Инициализация /ai-docs/, аудит репозитория, ветка ai/upgrade | — | DONE | 2026-12-21 | evidence/step-0.0-audit.txt |
| Ф0-1 | Ф0 | Восстановить модуль app: MainActivity, Sln1VpnService в dex | П-01 | DONE | 2026-12-21 | evidence/step-F0-1-vps.txt |
| Ф0-2 | Ф0 | Релизный keystore и подпись сборки | П-02 | BLOCKED | 2026-12-21 | evidence/step-F0-2-check.txt, evidence/step-F0-2-backup-guide.md |
| Ф0-3 | Ф0 | R8 full mode + ProGuard-правила для JNI | П-02 | BLOCKED | 2026-12-21 | evidence/step-F0-3-check.txt |
| Ф0-4 | Ф0 | CI/CD: сборка, тесты, подпись из тега | П-02 | WAITING | — | — |
| Ф0-5 | Ф0 | Первый замер базы метрик | П-19 | WAITING | — | — |
| Ф1-1 | Ф1 | Домены api/call/relay/vpn, TLS 1.3, HSTS | П-06 | WAITING | — | — |
| Ф1-2 | Ф1 | Клиент без cleartext-эндпоинтов | П-06 | WAITING | — | — |
| Ф1-3 | Ф1 | Certificate pinning + backup-пины | П-06 | WAITING | — | — |
| Ф1-4 | Ф1 | TURN (coturn) с временными ключами | П-14 | WAITING | — | — |
| Ф1-5 | Ф1 | Android Keystore + EncryptedStorage | П-12 | WAITING | — | — |
| Ф1-6 | Ф1 | WebView hardening + CSP | П-05 | WAITING | — | — |
| Ф1-7 | Ф1 | Серверный hardening, логи, SIEM-алерты | П-14 | WAITING | — | — |
| Ф1-8 | Ф1 | SAST/DAST в CI (Semgrep, MobSF) | П-04 | WAITING | — | — |
| Ф2-1 | Ф2 | Статический аудит sln3::crypto | П-08 | WAITING | — | — |
| Ф2-2 | Ф2 | Спецификация handshake SLN-v2 | П-07 | WAITING | — | — |
| Ф2-3 | Ф2 | Реализация X25519+ML-KEM-768 | П-07 | WAITING | — | — |
| Ф2-4 | Ф2 | Fuzzing-таргеты + Wycheproof-векторы | П-09 | WAITING | — | — |
| Ф2-5 | Ф2 | DPI-обфускация: uTLS + паддинги | П-10 | WAITING | — | — |
| Ф2-6 | Ф2 | Обновление OpenSSL, единый модуль handshake | П-08 | WAITING | — | — |
| Ф2-7 | Ф2 | Нагрузочный стенд и хаос-тесты | П-16 | WAITING | — | — |
| Ф3-1 | Ф3 | X3DH + Double Ratchet (E2E-сессии) | П-11 | WAITING | — | — |
| Ф3-2 | Ф3 | ML-KEM-768 гибрид в мессенджере | П-11 | WAITING | — | — |
| Ф3-3 | Ф3 | SQLCipher для локальной БД сообщений | П-13 | WAITING | — | — |
| Ф3-4 | Ф3 | Верификация ключей: QR и safety numbers | П-11 | WAITING | — | — |
| Ф3-5 | Ф3 | Privacy-политика, retention = 0 | П-20 | WAITING | — | — |
| Ф4-1 | Ф4 | Внешний пентест клиента и серверов | П-18 | WAITING | — | — |
| Ф4-2 | Ф4 | Bug bounty с приватным стендом | П-18 | WAITING | — | — |
| Ф4-3 | Ф4 | Дашборд метрик и алерты (SLO) | П-19 | WAITING | — | — |
| Ф4-4 | Ф4 | Релиз 3.0 с профилем SLN-v2 | П-17 | WAITING | — | — |
