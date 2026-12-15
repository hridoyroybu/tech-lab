import axios from 'axios';
import { logger } from './lib/logger';

/**
 * Field names whose values must never reach the logs (OAuth codes, tokens,
 * secrets). Matched case-insensitively against JSON keys and form fields.
 */
const SENSITIVE_KEYS = new Set([
  'access_token', 'id_token', 'refresh_token', 'code', 'code_verifier',
  'client_secret', 'password', 'token', 'authorization', 'secret',
]);

/** URLs whose bodies are never logged at all — everything in them is a credential. */
const NO_BODY_URL_PATTERNS = [/\/oauth2\/token/i, /\/oauth2\/revoke/i];

const MAX_LOG_CHARS = 300;

function redactObject(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactObject);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) =>
        SENSITIVE_KEYS.has(k.toLowerCase()) ? [k, '[REDACTED]'] : [k, redactObject(v)],
      ),
    );
  }
  return value;
}

/** Redact a body for logging. Handles JSON objects, JSON strings and form-encoded strings. */
export function redactBody(body: unknown): string {
  if (body === undefined || body === null) return '';
  if (typeof body === 'string') {
    try {
      return JSON.stringify(redactObject(JSON.parse(body))).slice(0, MAX_LOG_CHARS);
    } catch {
      // Not JSON — treat as x-www-form-urlencoded if it looks like it.
      if (body.includes('=')) {
        const params = new URLSearchParams(body);
        for (const key of [...params.keys()]) {
          if (SENSITIVE_KEYS.has(key.toLowerCase())) params.set(key, '[REDACTED]');
        }
        return params.toString().slice(0, MAX_LOG_CHARS);
      }
      return body.slice(0, MAX_LOG_CHARS);
    }
  }
  if (body instanceof URLSearchParams) return redactBody(body.toString());
  return JSON.stringify(redactObject(body)).slice(0, MAX_LOG_CHARS);
}

function bodyLoggingAllowed(url: string | undefined): boolean {
  return !NO_BODY_URL_PATTERNS.some(re => re.test(url ?? ''));
}

/**
 * Installs global axios interceptors that log every outgoing HTTP request and
 * its response/error to stdout. Useful when debugging upstream calls (Cognito,
 * API Gateway, etc.).
 *
 * Security: bodies of OAuth token endpoints are never logged, and any other
 * body has credential-looking fields replaced with [REDACTED] before the
 * (truncated) body is printed. Authorization headers are never printed.
 */
export function registerAxiosLogger(): void {
  axios.interceptors.request.use(req => {
    logger.debug('Outgoing HTTP request', {
      method: req.method?.toUpperCase(),
      url: req.url,
      authorization: req.headers['Authorization'] ? '[redacted]' : undefined,
      body: req.data ? (bodyLoggingAllowed(req.url) ? redactBody(req.data) : '[omitted: credential endpoint]') : undefined,
    });
    return req;
  });

  axios.interceptors.response.use(
    res => {
      logger.debug('HTTP response', {
        status: res.status, url: res.config.url,
        body: bodyLoggingAllowed(res.config.url) ? redactBody(res.data) : '[omitted: credential endpoint]',
      });
      return res;
    },
    err => {
      // Error bodies from token endpoints are just {error, error_description} — safe after redaction.
      logger.warn('HTTP error response', { status: err.response?.status, url: err.config?.url, body: redactBody(err.response?.data) });
      return Promise.reject(err);
    },
  );
}
