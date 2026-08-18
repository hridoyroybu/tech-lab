import { Router, Request, Response } from 'express';
import axios from 'axios';

export const lambdaRouter = Router();

const API_GATEWAY_URL = 'https://zlmpw19ug8.execute-api.eu-north-1.amazonaws.com/dev/save-note';

/**
 * Backend proxy to an AWS API Gateway → Lambda endpoint. The frontend sends
 * its Cognito ID token in X-Id-Token and we forward it as Authorization,
 * because API Gateway's Cognito authorizer expects an ID token (not the
 * access token used for /api/* on this server).
 */
lambdaRouter.post('/invoke', async (req: Request, res: Response) => {
  // Frontend sends its Cognito ID token in X-Id-Token for the backend to forward
  const idToken = req.headers['x-id-token'] as string | undefined;

  if (!idToken) {
    res.status(401).json({ error: 'X-Id-Token header is required' });
    return;
  }

  // Validate that the body contains the expected shape
  const { body } = req.body as { body?: string };
  if (!body) {
    res.status(400).json({ error: 'Request body must contain a "body" string field' });
    return;
  }

  // Verify the nested payload has required fields
  let parsed: { itemId?: string; title?: string; addedBy?: string };
  try {
    parsed = JSON.parse(body);
  } catch {
    res.status(400).json({ error: '"body" must be a valid JSON string' });
    return;
  }

  if (!parsed.itemId?.trim() || !parsed.title?.trim() || !parsed.addedBy?.trim()) {
    res.status(400).json({ error: 'itemId, title, and addedBy are required inside body' });
    return;
  }

  const start = Date.now();

  try {
    // Forward to API Gateway with the user's ID token as Authorization
    const response = await axios.post(
      API_GATEWAY_URL,
      { body },
      {
        headers: {
          'Authorization': idToken,
          'Content-Type': 'application/json',
        },
      }
    );

    res.status(response.status).json({
      ...response.data,
      invokedVia: 'backend-proxy',
      elapsed: Date.now() - start,
    });
  } catch (err: unknown) {
    if (axios.isAxiosError(err) && err.response) {
      res.status(err.response.status).json({
        error: 'API Gateway error',
        detail: err.response.data,
      });
    } else {
      res.status(502).json({ error: 'Failed to reach API Gateway', detail: String(err) });
    }
  }
});
