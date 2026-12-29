import 'dotenv/config';
import { Pool } from 'pg';
export const pool = new Pool({
  max: 10,
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 30000
});
pool.on('error', (error) => console.error('Idle database connection error:', error.message));
