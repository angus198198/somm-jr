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

    const [users, workspaces, wines, invoices, sales] = await Promise.all([
      sql`SELECT id, name, phone, created_at FROM somm_jr.users ORDER BY created_at DESC LIMIT 200`,
      sql`SELECT id, user_id, restaurant_name, is_active, left_at, created_at FROM somm_jr.workspaces ORDER BY created_at DESC LIMIT 300`,
      sql`SELECT id, workspace_id, wine_name, vintage, cost_price, sell_price, current_stock, par_level, supplier_name FROM somm_jr.wines ORDER BY id DESC LIMIT 500`,
      sql`SELECT id, workspace_id, invoice_number, receipt_key, receipt_url, total_amount, created_at FROM somm_jr.invoices ORDER BY created_at DESC LIMIT 300`,
      sql`SELECT id, workspace_id, wine_id, qty_bottles, unit_price, profit_amount, sold_at FROM somm_jr.sales ORDER BY sold_at DESC LIMIT 300`,
    ]);

    return NextResponse.json({
      ok: true,
      summary: {
        usersCount: users.length,
        workspacesCount: workspaces.length,
        winesCount: wines.length,
        invoicesCount: invoices.length,
        salesCount: sales.length,
      },
      users,
      workspaces,
      wines,
      invoices,
      sales,
    });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Admin query failed' }, { status: 500 });
  }
}