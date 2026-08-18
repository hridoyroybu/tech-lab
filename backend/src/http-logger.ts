import axios from 'axios';

/**
 * Installs global axios interceptors that log every outgoing HTTP request and
 * its response/error to stdout. Useful when debugging upstream calls (Cognito,
 * API Gateway, etc.). Authorization tokens and large payloads are redacted/truncated.
 */
export function registerAxiosLogger(): void {
  axios.interceptors.request.use(req => {
    console.log('\n→ OUTGOING REQUEST');
    console.log(`  ${req.method?.toUpperCase()} ${req.url}`);
    if (req.headers['Authorization']) {
      console.log('  Authorization: Bearer [token]');
    }
    if (req.data) {
      console.log('  Body:', typeof req.data === 'string'
        ? req.data.slice(0, 300)
        : JSON.stringify(req.data).slice(0, 300)
      );
    }
    return req;
  });

  axios.interceptors.response.use(
    res => {
      console.log('\n← RESPONSE', res.status, res.config.url);
      console.log('  Data:', JSON.stringify(res.data).slice(0, 300));
      return res;
    },
    err => {
      console.log('\n← ERROR RESPONSE', err.response?.status, err.config?.url);
      console.log('  Data:', JSON.stringify(err.response?.data).slice(0, 300));
      return Promise.reject(err);
    }
  );
}
