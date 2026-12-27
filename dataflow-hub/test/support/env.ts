/** Made-up settings for the tests. Import this file before anything from src/. */
import os from 'node:os';
import path from 'node:path';
import { pgUrl, redisUrl } from '../../../test-support/stack';

export const TEST_DB = 'dataflow_test';
export const FILES_DIR = path.join(os.tmpdir(), `dataflow-hub-test-${process.pid}`);

Object.assign(process.env, {
  LOG_LEVEL: process.env['TEST_LOGS'] ? 'info' : 'silent',
  DATABASE_URL: pgUrl(TEST_DB),
  REDIS_URL: redisUrl('dataflow-hub'),
  GATEWAY_HMAC_SECRET: 'test-secret',
  GATEWAY_TIMESTAMP_TOLERANCE: '30',
  MAX_FILE_SIZE: '1000000',
  UPLOAD_DIR: path.join(FILES_DIR, 'uploads'),
  PROCESSED_DIR: path.join(FILES_DIR, 'processed'),
});
