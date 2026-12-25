import crypto from 'crypto';

/**
 * Gateway → internal service request signing (v2).
 *
 * KEEP IN SYNC with backend/src/lib/gateway-signature.ts, scale-hub and
 * dataflow-hub/src/lib/gateway-signature.ts — every side must
 * build the exact same canonical string.
 *
 * Signs: version, timestamp, request id, method, path + query, identity
 * headers (user id, email, role) and content length. The body itself is not
 * hashed because uploads are streamed through the gateway; replay of a
 * captured request is blocked by the one-time request-id check in
 * gatewayGuard.
 */
export const GATEWAY_SIGNATURE_VERSION = 'v2';

export interface GatewaySignatureInput {
  timestamp: string;
  requestId: string;
  method: string;
  pathWithQuery: string;
  userId: string;
  email: string;
  role: string;
  contentLength: string;
}

export function canonicalGatewayString(input: GatewaySignatureInput): string {
  return [
    GATEWAY_SIGNATURE_VERSION,
    input.timestamp,
    input.requestId,
    input.method.toUpperCase(),
    input.pathWithQuery,
    input.userId,
    input.email,
    input.role,
    input.contentLength,
  ].join('\n');
}

/** Returns the header value `sha256=<hex>`. */
export function signGatewayRequest(secret: string, input: GatewaySignatureInput): string {
  const digest = crypto
    .createHmac('sha256', secret)
    .update(canonicalGatewayString(input))
    .digest('hex');
  return `sha256=${digest}`;
}

/** Constant-time comparison of two `sha256=<hex>` header values. */
export function signaturesMatch(received: string, expected: string): boolean {
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
