import { NextResponse } from 'next/server';
import { neon } from '@neondatabase/serverless';

export async function GET(request) {
  try {
    const passcode = request.headers.get('x-admin-passcode') || '';
    const expected = process.env.ADMIN_PASSCODE || '';

    if (!expected || passcode !== expected) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const sql = neon(process.env.DATABASE_URL);

    const tableRows = await sql`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'somm_jr'
        AND table_type = 'BASE TABLE'
      ORDER BY table_name ASC
    `;

    const tables = {};
    const summary = {};

    for (const row of tableRows) {
      const tableName = String(row.table_name || '').replace(/[^a-zA-Z0-9_]/g, '');
      if (!tableName) continue;
      try {
        const rows = await sql.query(
          `SELECT * FROM somm_jr."${tableName}" LIMIT 300`
        );
        tables[tableName] = rows || [];
        summary[tableName] = (rows || []).length;
      } catch (innerErr) {
        tables[tableName] = [{ error: innerErr.message || 'Read failed' }];
        summary[tableName] = 0;
      }
    }

    return NextResponse.json({
      ok: true,
      tableNames: Object.keys(tables),
      summary,
      tables,
    });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Admin query failed' }, { status: 500 });
  }
}