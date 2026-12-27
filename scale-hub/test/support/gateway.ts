import { randomUUID } from 'node:crypto';
// The gateway's own code, so the tests sign requests exactly like the real thing.
import { signGatewayRequest } from '../../../backend/src/lib/gateway-signature';

interface Signed { method?: string; path?: string; userId?: string; contentLength?: string; timestamp?: string; requestId?: string }

/** The headers the gateway adds to a request of this user. */
export function signedHeaders({ method = 'GET', path = '/accounts', userId = 'user-1', contentLength = '', ...rest }: Signed = {}): Record<string, string> {
  const timestamp = rest.timestamp ?? new Date().toISOString();
  const requestId = rest.requestId ?? randomUUID();
  const email = `${userId}@example.test`;
  return {
    'x-user-id': userId, 'x-user-email': email, 'x-user-role': 'member', 'x-request-id': requestId, 'x-gateway-timestamp': timestamp,
    'x-gateway-hmac': signGatewayRequest('test-secret', { timestamp, requestId, method, pathWithQuery: path, userId, email, role: 'member', contentLength }),
  };
}
