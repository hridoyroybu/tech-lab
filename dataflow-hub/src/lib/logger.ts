/**
 * Structured JSON logger for DataFlowHub.
 *
 * Every log line is a single JSON object written to stdout, making it easy
 * to parse in Docker, CloudWatch, or any log aggregator. The logger enriches
 * each entry with a timestamp, level, and optional context fields (requestId,
 * userId, orgId) so logs can be correlated across requests and workers.
 *
 * LOG_LEVEL (debug | info | warn | error, default info) filters output.
 */

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

// Read directly from env (not config) so the logger works before config loads.
const configured = (process.env['LOG_LEVEL'] ?? 'info').toLowerCase() as LogLevel;
const minLevel = LEVEL_ORDER[configured] ?? LEVEL_ORDER.info;

interface LogContext {
  requestId?: string;
  userId?: string;
  orgId?: string;
  [key: string]: unknown;
}

function write(level: LogLevel, msg: string, context?: LogContext): void {
  if (LEVEL_ORDER[level] < minLevel) return;
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    service: 'dataflow-hub',
    msg,
    ...context,
  };
  process.stdout.write(JSON.stringify(entry) + '\n');
}

export const logger = {
  debug: (msg: string, ctx?: LogContext) => write('debug', msg, ctx),
  info:  (msg: string, ctx?: LogContext) => write('info', msg, ctx),
  warn:  (msg: string, ctx?: LogContext) => write('warn', msg, ctx),
  error: (msg: string, ctx?: LogContext) => write('error', msg, ctx),
};
