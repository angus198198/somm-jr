import { Pool } from 'pg';

const globalForNeon = globalThis;

if (!globalForNeon.__sommJrNeonPool) {
  globalForNeon.__sommJrNeonPool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
      rejectUnauthorized: false,
    },
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });

  globalForNeon.__sommJrNeonPool.on('connect', (client) => {
    client.query('SET search_path TO somm_jr, public').catch((err) => {
      console.error('Failed to set somm_jr search_path:', err);
    });
  });
}

export const dbPool = globalForNeon.__sommJrNeonPool;

export async function queryNeon(text, params = []) {
  const client = await dbPool.connect();
  try {
    await client.query('SET search_path TO somm_jr, public');
    return await client.query(text, params);
  } finally {
    client.release();
  }
}