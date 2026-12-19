import { NextResponse } from 'next/server';
import { dbPool, queryNeon } from '@/lib/neon';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const workspaceId = searchParams.get('workspaceId');

    if (!workspaceId) {
      return NextResponse.json({ error: '缺少 workspaceId' }, { status: 400 });
    }

    const res = await queryNeon(
      `SELECT
         i.id,
         i.workspace_id,
         i.supplier_id,
         COALESCE(s.supplier_name, '未指定供應商') AS supplier_name,
         i.invoice_number,
         i.invoice_date,
         i.due_date,
         i.receipt_image_url,
         i.confirmed_by_user,
         i.created_at,
         COUNT(ii.id)::int AS item_count,
         COALESCE(SUM(ii.bottle_qty), 0) AS total_bottles
       FROM somm_jr.purchase_invoices i
       LEFT JOIN somm_jr.suppliers s ON s.id = i.supplier_id
       LEFT JOIN somm_jr.invoice_items ii ON ii.invoice_id = i.id
       WHERE i.workspace_id = $1
       GROUP BY i.id, s.supplier_name
       ORDER BY i.invoice_date DESC, i.created_at DESC`,
      [workspaceId]
    );

    return NextResponse.json({ invoices: res.rows });
  } catch (err) {
    console.error('GET /api/somm-jr/invoices error:', err);
    return NextResponse.json({ error: '讀取發票失敗' }, { status: 500 });
  }
}

export async function POST(request) {
  const client = await dbPool.connect();
  try {
    const body = await request.json();
    const {
      workspaceId,
      supplierId = null,
      supplierName = null,
      invoiceNumber = null,
      invoiceDate,
      dueDate = null,
      receiptImageUrl = null,
      ocrRawJson = null,
      items = [],
    } = body || {};

    if (!workspaceId || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { error: '缺少 workspaceId 或發票明細 items' },
        { status: 400 }
      );
    }

    await client.query('BEGIN');
    await client.query('SET search_path TO somm_jr, public');

    // 若有填寫 supplierName（例如 OCR 抽出後經用家確認/更改），自動對應或新增至 suppliers
    let resolvedSupplierId = supplierId || null;
    const cleanSupplierName = String(supplierName || '').trim();
    if (!resolvedSupplierId && cleanSupplierName) {
      const supRes = await client.query(
        `INSERT INTO somm_jr.suppliers
           (workspace_id, supplier_name, default_moq, default_credit_terms)
         VALUES ($1, $2, 6, '30 Days')
         ON CONFLICT (workspace_id, supplier_name) DO UPDATE SET
           updated_at = NOW()
         RETURNING id`,
        [workspaceId, cleanSupplierName]
      );
      resolvedSupplierId = supRes.rows[0].id;
    }

    const invRes = await client.query(
      `INSERT INTO somm_jr.purchase_invoices
         (workspace_id, supplier_id, invoice_number, invoice_date, due_date,
          receipt_image_url, ocr_raw_json, confirmed_by_user)
       VALUES ($1, $2, $3, COALESCE($4::date, CURRENT_DATE), $5::date, $6, $7::jsonb, TRUE)
       RETURNING *`,
      [
        workspaceId,
        resolvedSupplierId,
        invoiceNumber,
        invoiceDate || null,
        dueDate,
        receiptImageUrl,
        ocrRawJson ? JSON.stringify(ocrRawJson) : null,
      ]
    );

    const invoice = invRes.rows[0];

    for (const item of items) {
      const wineId = item.wineId;
      const casesQty = Number(item.casesQty ?? 0) || 0;
      const bottlesPerCase = Math.max(1, Number(item.bottlesPerCase ?? 6) || 6);
      const bottleQty = Number(item.bottleQty ?? casesQty * bottlesPerCase) || 0;
      const unitCost = Number(item.unitCost ?? 0) || 0;

      if (!wineId || bottleQty <= 0) continue;

      await client.query(
        `INSERT INTO somm_jr.invoice_items
           (invoice_id, wine_id, cases_qty, bottles_per_case, bottle_qty, unit_cost)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [invoice.id, wineId, casesQty, bottlesPerCase, bottleQty, unitCost]
      );

      await client.query(
        `INSERT INTO somm_jr.stock_movements
           (workspace_id, wine_id, movement_type, qty_delta, unit_cost_snapshot, reference_id, note)
         VALUES ($1, $2, 'invoice_in', $3, $4, $5, $6)`,
        [
          workspaceId,
          wineId,
          bottleQty,
          unitCost,
          invoice.id,
          invoiceNumber ? `發票入貨 #${invoiceNumber}` : '發票入貨',
        ]
      );

      await client.query(
        `UPDATE somm_jr.wines
         SET current_stock = current_stock + $1,
             cost_price = CASE WHEN $2 > 0 THEN $2 ELSE cost_price END,
             supplier_id = COALESCE($3, supplier_id)
         WHERE id = $4 AND workspace_id = $5`,
        [bottleQty, unitCost, resolvedSupplierId, wineId, workspaceId]
      );
    }

    await client.query('COMMIT');
    return NextResponse.json({
      success: true,
      invoice,
      supplierId: resolvedSupplierId,
      supplierName: cleanSupplierName || null,
    }, { status: 201 });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('POST /api/somm-jr/invoices error:', err);
    return NextResponse.json({ error: '儲存發票入貨失敗' }, { status: 500 });
  } finally {
    client.release();
  }
}