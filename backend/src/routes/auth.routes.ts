import { Router, Request, Response } from 'express';
import axios, { AxiosError } from 'axios';
import { config } from '../config';
import { logger } from '../lib/logger';

export const authRouter = Router();

/**
 * OAuth 2.0 PKCE authorization-code exchange. The SPA hands us the `code`
 * returned by Cognito's hosted UI along with the matching `code_verifier`;
 * we POST them to Cognito's /oauth2/token to swap for the actual tokens.
 * Done server-side so a client secret (when configured) never reaches the browser.
 */
authRouter.get('/callback', async (req: Request, res: Response) => {
  const { code, redirect_uri, code_verifier } = req.query as Record<string, string>;

  if (!code || !redirect_uri || !code_verifier) {
    res.status(400).json({ error: 'Missing required parameters: code, redirect_uri, code_verifier' });
    return;
  }

  const params = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: config.COGNITO_CLIENT_ID,
    code,
    redirect_uri,
    code_verifier,
  });

  const headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded' };
  if (config.COGNITO_CLIENT_SECRET) {
    const credentials = Buffer.from(`${config.COGNITO_CLIENT_ID}:${config.COGNITO_CLIENT_SECRET}`).toString('base64');
    headers['Authorization'] = `Basic ${credentials}`;
  }

  try {
    const response = await axios.post(config.TOKEN_ENDPOINT, params.toString(), { headers });

    const { access_token, id_token, expires_in } = response.data as {
      access_token: string;
      id_token: string;
      expires_in: number;
    };

    res.json({ access_token, id_token, expires_in, refresh_token: response.data.refresh_token });
  } catch (err) {
    const axiosErr = err as AxiosError<{ error: string; error_description?: string }>;
    const cognitoError = axiosErr.response?.data;
    logger.error('Cognito token exchange failed:', cognitoError ?? axiosErr.message);
    res.status(502).json({
      error: cognitoError?.error ?? 'token_exchange_failed',
      error_description: cognitoError?.error_description ?? axiosErr.message,
      token_endpoint: config.TOKEN_ENDPOINT,
    });
  }
});

/**
 * Exchange a Cognito refresh_token for a fresh access_token + id_token.
 * Called by the SPA when its access token is near expiry, so the user stays
 * logged in without bouncing through the hosted UI again.
 */
authRouter.post('/refresh', async (req: Request, res: Response) => {
  const { refresh_token } = req.body as { refresh_token: string };

  if (!refresh_token) {
    res.status(400).json({ error: 'Missing refresh_token' });
    return;
  }

  const params = new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: config.COGNITO_CLIENT_ID,
    refresh_token,
  });

  const headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded' };
  if (config.COGNITO_CLIENT_SECRET) {
    const credentials = Buffer.from(`${config.COGNITO_CLIENT_ID}:${config.COGNITO_CLIENT_SECRET}`).toString('base64');
    headers['Authorization'] = `Basic ${credentials}`;
  }

  try {
    const response = await axios.post(config.TOKEN_ENDPOINT, params.toString(), { headers });
    const { access_token, id_token, expires_in } = response.data as {
      access_token: string;
      id_token: string;
      expires_in: number;
    };
    // Cognito does not rotate the refresh token — return the same one
    res.json({ access_token, id_token, expires_in, refresh_token });
  } catch (err) {
    const axiosErr = err as AxiosError<{ error: string; error_description?: string }>;
    const cognitoError = axiosErr.response?.data;
    logger.error('Cognito refresh failed:', cognitoError ?? axiosErr.message);
    res.status(502).json({
      error: cognitoError?.error ?? 'refresh_failed',
      error_description: cognitoError?.error_description ?? axiosErr.message,
    });
  }
});
