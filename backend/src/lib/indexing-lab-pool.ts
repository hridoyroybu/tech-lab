import { Pool } from 'pg';
import { config } from '../config';

/** Connection for the indexing page. It uses its own schema, "indexing_lab". */
export const indexingLabPool = new Pool({
  connectionString: config.POSTGRES_LAB_DATABASE_URL,
  max: 6,
});
