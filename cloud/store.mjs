import pg from 'pg';
import { storageKey, seal, open, MAX_SNAPSHOT_BYTES } from './snapshot.mjs';
import { runWorker } from './run-worker.mjs';

let pool;
function database() {
  if (!pool) {
    const url = new URL(process.env.DATABASE_URL || '');
    if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('Database is not configured.');
    for (const key of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert']) url.searchParams.delete(key);
    pool = new pg.Pool({ connectionString: url.toString(), ssl: { rejectUnauthorized: true },
      max: 2, connectionTimeoutMillis: 10000, idleTimeoutMillis: 10000 });
    pool.on('error', () => {});
  }
  return pool;
}

// One transaction holds a PostgreSQL advisory lock while the SQLite engine runs.
// This preserves the engine's transactions and prevents lost updates across instances.
export async function processCloudRequest(input) {
  const key = storageKey(process.env.REFUNDOS_STORAGE_KEY);
  const client = await database().connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL lock_timeout = '10s'");
    await client.query('SELECT pg_advisory_xact_lock(726431905)');
    await client.query('CREATE TABLE IF NOT EXISTS refundos_cloud_state (id integer PRIMARY KEY CHECK (id=1), payload bytea NOT NULL)');
    const result = await client.query('SELECT payload FROM refundos_cloud_state WHERE id=1');
    const snapshot = result.rows.length ? open(result.rows[0].payload, key) : null;
    const output = await runWorker({ ...input, snapshot });
    const next = Buffer.from(output.snapshot);
    if (next.length > MAX_SNAPSHOT_BYTES) throw new Error('Pilot storage limit reached.');
    await client.query('INSERT INTO refundos_cloud_state(id,payload) VALUES (1,$1) ON CONFLICT(id) DO UPDATE SET payload=EXCLUDED.payload', [seal(next, key)]);
    await client.query('COMMIT');
    return output.response;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
