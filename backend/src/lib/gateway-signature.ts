import crypto from 'crypto';

/**
 * Gateway → internal service request signing (v2).
 *
 * KEEP IN SYNC with dataflow-hub/src/lib/gateway-signature.ts — both sides
 * must build the exact same canonical string.
 *
 * v1 signed only `timestamp:requestId:METHOD:path`, so the query string and
 * the identity headers (x-user-id, x-user-email, x-user-role) could be
 * changed without breaking the signature. v2 signs all of them, plus the
 * content length. The body itself is not hashed because uploads are streamed
 * (hashing would require buffering up to 50 MB in the gateway); the receiver
 * also rejects reused request ids, so a captured request cannot be replayed.
 */
export const GATEWAY_SIGNATURE_VERSION = 'v2';

export interface GatewaySignatureInput {
  timestamp: string;      // ISO-8601, also sent as x-gateway-timestamp
  requestId: string;      // x-request-id, used as a one-time nonce
  method: string;         // HTTP method
  pathWithQuery: string;  // raw request target on the internal service, e.g. /jobs?limit=10
  userId: string;         // x-user-id
  email: string;          // x-user-email
  role: string;           // x-user-role
  contentLength: string;  // content-length header or '' (chunked / no body)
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
