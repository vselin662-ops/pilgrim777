/**
 * Заглушка для сканеров и неавторизованных проб секретных путей.
 * Использует оригинальное изображение из скриншота (без хрома терминала и IP).
 * Отдаёт быстрый HTTP 404 без удержания сокетов (защита от self-DoS).
 */
import fs from 'node:fs';

const DECOY_IMG_BASE64 = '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';

const VPS_BRAILLE_PATH = '/usr/local/share/icon_braille.txt';

export function getDecoyPlainText(): string {
  try {
    if (fs.existsSync(VPS_BRAILLE_PATH)) {
      const content = fs.readFileSync(VPS_BRAILLE_PATH, 'utf8').trim();
      if (content.length > 0) return content + '\n';
    }
  } catch {
    // Fallback cleanly if file is absent or unreadable
  }
  return 'ИИСУС ЖИВ!\nСекретов здесь нет.\n';
}

export const DECOY_HTML_PAGE = `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>Иисус жив!</title>
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      min-height: 100vh;
      background: #000;
      color: #f5e6c8;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }
    img {
      display: block;
      max-width: min(92vw, 420px);
      max-height: 88vh;
      width: auto;
      height: auto;
      object-fit: contain;
    }
  </style>
</head>
<body>
  <img src="data:image/png;base64,${DECOY_IMG_BASE64}" alt="Иисус жив!" />
</body>
</html>
`;

const DECOY_EXACT_PATHS = new Set([
  '/.env',
  '/.git',
  '/.git/config',
  '/.git/head',
  '/.svn/entries',
  '/.hg/requires',
  '/.ds_store',
  '/.htaccess',
  '/.htpasswd',
  '/wp-login.php',
  '/wp-config.php',
  '/xmlrpc.php',
  '/admin.php',
  '/config.php',
  '/config.json',
  '/config.yml',
  '/config.yaml',
  '/phpinfo.php',
  '/info.php',
  '/eval-stdin.php',
  '/id_rsa',
  '/id_ed25519',
  '/backup.zip',
  '/backup.sql',
  '/dump.sql',
  '/db.sqlite',
  '/database.sql',
  '/server-status',
  '/server-info',
  '/api/.env',
  '/api/config',
  '/debug/vars',
  '/debug/pprof',
  '/credentials.json',
  '/secrets.json',
  '/keystore.properties',
  '/vpn_seed.cfg',
]);

const DECOY_PREFIX_PATHS = [
  '/.env.',
  '/.git/',
  '/.svn/',
  '/.ssh/',
  '/.aws/',
  '/wp-admin',
  '/wp-content/',
  '/wp-includes/',
  '/phpmyadmin',
  '/pma',
  '/actuator',
  '/vendor/phpunit',
];

const DECOY_EXTENSIONS = [
  '.env', '.php', '.asp', '.aspx', '.jsp', '.cgi', '.sql', '.sqlite', '.db',
  '.bak', '.old', '.orig', '.save', '.swp', '.swo', '.tmp',
  '.ini', '.conf', '.cfg', '.log', '.yml', '.yaml', '.toml',
  '.key', '.pem', '.crt', '.p12', '.pfx', '.jks', '.keystore',
  '.tar', '.gz', '.tgz', '.zip', '.rar', '.7z', '.sh', '.py', '.rb', '.pl',
];

const CANARY_EXACT_PATHS = new Set([
  '/admin/export-keys',
  '/admin/backup',
  '/internal/secrets',
  '/api/v1/admin/tokens',
  '/api/internal/dump',
  '/keys/master.json',
  '/backup/users.sql',
  '/debug/env',
  '/vault/keys',
  '/config/production.env',
  '/vpn/master.key',
  '/relay/admin/export',
]);

const ALLOWED_DOT_PREFIXES = [
  '/.well-known/security.txt',
  '/.well-known/acme-challenge/',
];

export type ProbeKind = 'none' | 'decoy' | 'canary';

export function sanitizeForLog(value: string, maxLen = 120): string {
  return String(value ?? '')
    .replace(/[\r\n\t\x00-\x1f\x7f]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function classifyProbePath(rawPath: string): ProbeKind {
  let decoded = rawPath;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return 'decoy';
  }
  const low = decoded.toLowerCase();
  if (low.includes('..') || low.includes('\0') || low.includes('\\')) return 'decoy';
  if (CANARY_EXACT_PATHS.has(low)) return 'canary';
  if (DECOY_EXACT_PATHS.has(low)) return 'decoy';
  if (DECOY_PREFIX_PATHS.some((prefix) => low.startsWith(prefix))) return 'decoy';
  if (low.startsWith('/.') && !ALLOWED_DOT_PREFIXES.some((ok) => low.startsWith(ok))) return 'decoy';
  if (low.includes('/.') && !ALLOWED_DOT_PREFIXES.some((ok) => low.startsWith(ok))) return 'decoy';
  if (DECOY_EXTENSIONS.some((ext) => low.endsWith(ext))) return 'decoy';
  return 'none';
}

export function isDecoyProbePath(rawPath: string): boolean {
  return classifyProbePath(rawPath) !== 'none';
}

const ALERT_IP_COOLDOWN_MS = 10 * 60 * 1000;
const ALERT_GLOBAL_WINDOW_MS = 60 * 60 * 1000;
const ALERT_GLOBAL_MAX = 12;
const alertIpCooldowns = new Map<string, number>();
let alertGlobalTimestamps: number[] = [];

export function appendSecurityLogLine(line: string): void {
  const logFile = process.env.PILIGRIM_SECURITY_LOG?.trim();
  if (!logFile) return;
  fs.appendFile(logFile, `${line}\n`, 'utf8', () => {
    // Non-fatal: stdout/journald already records the event
  });
}

export async function sendCanaryTelegramAlert(params: {
  kind: 'canary' | 'decoy';
  ip: string;
  method: string;
  path: string;
  userAgent: string;
  service: string;
  hitCount: number;
}): Promise<void> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!botToken || !chatId) return;

  const now = Date.now();
  const safeIp = sanitizeForLog(params.ip, 64) || 'unknown';
  const lastForIp = alertIpCooldowns.get(safeIp) ?? 0;
  if (now - lastForIp < ALERT_IP_COOLDOWN_MS) return;

  alertGlobalTimestamps = alertGlobalTimestamps.filter((ts) => now - ts < ALERT_GLOBAL_WINDOW_MS);
  if (alertGlobalTimestamps.length >= ALERT_GLOBAL_MAX) return;

  alertIpCooldowns.set(safeIp, now);
  alertGlobalTimestamps.push(now);
  if (alertIpCooldowns.size > 2000) {
    for (const [k, ts] of alertIpCooldowns.entries()) {
      if (now - ts >= ALERT_IP_COOLDOWN_MS) alertIpCooldowns.delete(k);
    }
  }

  const label = params.kind === 'canary' ? 'CANARY-ЛОВУШКА' : 'ПОВТОРНЫЙ СКАН';
  const message = [
    `[PILIGRIM] ${label}`,
    `Сервис: ${sanitizeForLog(params.service, 40)}`,
    `IP: ${safeIp}`,
    `Запрос: ${sanitizeForLog(params.method, 10)} ${sanitizeForLog(params.path, 120)}`,
    `Попаданий за минуту: ${params.hitCount}`,
    `UA: ${sanitizeForLog(params.userAgent, 120) || '-'}`,
    'Ответ: 404 (Иисус жив!)',
  ].join('\n');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const body = new URLSearchParams({
      chat_id: chatId,
      text: message,
      disable_web_page_preview: 'true',
    });
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      redirect: 'error',
      signal: controller.signal,
    });
  } catch {
    // Never let alerting affect request handling
  } finally {
    clearTimeout(timer);
  }
}

