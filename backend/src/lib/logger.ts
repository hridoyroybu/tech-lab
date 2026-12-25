/**
 * Structured JSON logger (one line per event) — same shape as dataflow-hub and
 * scale-hub, so logs from every service can be read and filtered the same way.
 *
 *   logger.info('Upstream listening', { port: 3001 })
 *   logger.error('Token exchange failed', err)          // Error → error + stack
 *   logger.warn('Redis error:', err.message)            // extra strings are appended to msg
 *
 * LOG_LEVEL = debug | info (default) | warn | error.
 */
type Level = 'debug' | 'info' | 'warn' | 'error';
const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

function threshold(): number {
  return ORDER[(process.env['LOG_LEVEL'] as Level) ?? 'info'] ?? ORDER.info;
}

export function formatLogLine(level: Level, msg: string, args: unknown[], now = new Date()): string {
  const meta: Record<string, unknown> = {};
  const extra: string[] = [];
  for (const a of args) {
    if (a instanceof Error) {
      meta['error'] = a.message;
      if (a.stack) meta['stack'] = a.stack;
    } else if (a !== null && typeof a === 'object' && !Array.isArray(a)) {
      Object.assign(meta, a);
    } else if (a !== undefined) {
      extra.push(typeof a === 'string' ? a : JSON.stringify(a));
    }
  }
  const text = extra.length ? `${msg} ${extra.join(' ')}` : msg;
  return JSON.stringify({ timestamp: now.toISOString(), level, service: 'backend', msg: text, ...meta });
}

function write(level: Level, msg: string, args: unknown[]) {
  if (ORDER[level] < threshold()) return;
  const line = formatLogLine(level, msg, args);
  (level === 'error' || level === 'warn' ? process.stderr : process.stdout).write(line + '\n');
}

export const logger = {
  debug: (msg: string, ...args: unknown[]) => write('debug', msg, args),
  info: (msg: string, ...args: unknown[]) => write('info', msg, args),
  warn: (msg: string, ...args: unknown[]) => write('warn', msg, args),
  error: (msg: string, ...args: unknown[]) => write('error', msg, args),
};
