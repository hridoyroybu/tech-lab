import { createRemoteJWKSet, jwtVerify, JWTPayload } from 'jose';
import { config } from '../config';

// createRemoteJWKSet fetches Cognito's public signing keys once, then caches
// them in memory (with background refresh on key rotation). Reusing this single
// instance avoids re-downloading the JWKS on every request.
const JWKS = createRemoteJWKSet(new URL(config.JWKS_URI));

/**
 * Verifies a Cognito-issued JWT signature against the cached JWKS and checks
 * the issuer claim. Rejects ID tokens — only access tokens (token_use=access)
 * are valid for API authorization.
 */
export async function verifyAccessToken(token: string): Promise<JWTPayload> {
  const { payload } = await jwtVerify(token, JWKS, {
    issuer: config.JWT_ISSUER,
  });

  if (payload['token_use'] !== 'access') {
    throw new Error('Token is not an access token');
  }

  return payload;
}

/**
 * Verifies a Cognito ID token so websocket handlers can trust display identity
 * such as email instead of accepting a spoofable client-sent author field.
 */
export async function verifyIdToken(token: string): Promise<JWTPayload> {
  const { payload } = await jwtVerify(token, JWKS, {
    issuer: config.JWT_ISSUER,
  });

  if (payload['token_use'] !== 'id') {
    throw new Error('Token is not an ID token');
  }

  return payload;
}
