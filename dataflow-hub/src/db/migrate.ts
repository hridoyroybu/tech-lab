import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';
import { pool as defaultPool } from './pool';
import { logger } from '../lib/logger';

export async function runMigrations(pool: Pool = defaultPool) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    // Create migrations tracking table
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    const migrationsDir = path.join(__dirname, 'migrations');
    const files = fs.readdirSync(migrationsDir).sort();

    for (const file of files) {
      if (!file.endsWith('.sql')) continue;

      const version = file;
      const { rows } = await client.query(
        'SELECT version FROM schema_migrations WHERE version = $1',
        [version]
      );

      if (rows.length === 0) {
        logger.info(`Running migration ${file}...`);
        const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
        await client.query(sql);
        await client.query(
          'INSERT INTO schema_migrations (version) VALUES ($1)',
          [version]
        );
        logger.info(`Migration ${file} applied successfully.`);
      } else {
        logger.info(`Migration ${file} already applied.`);
      }
    }

    await client.query('COMMIT');
    logger.info('All migrations completed successfully.');
  } catch (error) {
    await client.query('ROLLBACK');
    logger.error('Migration failed', { error: (error as Error).message });
    throw error;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  runMigrations()
    .then(() => defaultPool.end())
    .catch(async () => {
      await defaultPool.end();
      process.exit(1);
    });
}
