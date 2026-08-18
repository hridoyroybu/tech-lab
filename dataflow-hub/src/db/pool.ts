import { Pool, PoolConfig } from 'pg';
import { config } from '../config';
import { logger } from '../lib/logger';

const poolConfig: PoolConfig = {
  connectionString: config.DATABASE_URL,
  max: 20, // Max number of clients in the pool
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
};

export const pool = new Pool(poolConfig);

pool.on('error', (err, client) => {
  logger.error('Unexpected error on idle PostgreSQL client', {
    error: err.message,
    stack: err.stack,
  });
  // You might want to exit the process here or just log it
  // process.exit(-1);
});

pool.on('connect', (client) => {
  // Can be used to set session variables, etc.
});
