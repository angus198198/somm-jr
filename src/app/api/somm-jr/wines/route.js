import { NextResponse } from 'next/server';
import { queryNeon } from '@/lib/neon';

const CREDIT_TERMS_OPTIONS = [
  'COD',
  '7 Days',
  '14 Days',
  '30 Days',
  '45 Days',
  '60 Days',
  '90 Days',
];

const CATEGORY_OPTIONS = [
  'Red',
  'White',
  'Sparkling',
  'Rosé',
  'Sweet',
  'Sake',
  'Other',
];

const STATUS_OPTIONS = ['Active', 'BTG', 'Promo', 'Discontinued'];

let notesColumnReady = false;
async function ensureNotesColumn() {
  if (notesColumnReady) return;
  await queryNeon(
    `ALTER TABLE somm_jr.wines
       ADD COLUMN IF NOT EXISTS notes TEXT,
       ADD COLUMN IF NOT EXISTS glasses_per_bottle INTEGER NOT NULL DEFAULT 5,
       ADD COLUMN IF NOT EXISTS btg_price NUMERIC(12,2) DEFAULT NULL`
  );
  notesColumnReady = true;
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const workspaceId = searchParams.get('workspaceId');
    const archivedOnly = searchParams.get('archived') === '1';

    if (!workspaceId) {
      return NextResponse.json({ error: '缺少 workspaceId' }, { status: 400 });
    }

    await ensureNotesColumn();
    const [winesRes, suppliersRes] = await Promise.all([
      queryNeon(
        `SELECT
           w.id,
           w.workspace_id,
           w.supplier_id,
           COALESCE(s.supplier_name, '未指定供應商') AS supplier_name,
           w.wine_name,
           w.vintage,
           w.bottle_ml,
           w.category,
           w.sale_status,
           w.cost_price,
           w.menu_price,
           ROUND((w.menu_price - w.cost_price), 2) AS profit_per_bottle,
           CASE
             WHEN w.menu_price > 0 THEN ROUND(((w.menu_price - w.cost_price) / w.menu_price) * 100, 2)
             ELSE 0
           END AS gp_percent,
           w.moq,
           w.credit_terms,
           w.current_stock,
           w.reorder_threshold,
           w.suggested_order_qty,
           w.is_active,
           w.notes,
           COALESCE(w.glasses_per_bottle, 5) AS glasses_per_bottle,
           w.btg_price,
           ROUND((w.cost_price / GREATEST(COALESCE(w.glasses_per_bottle, 5), 1))::numeric, 2) AS btg_cost_per_glass,
           CASE
             WHEN COALESCE(w.btg_price, 0) > 0 THEN ROUND(((w.btg_price - (w.cost_price / GREATEST(COALESCE(w.glasses_per_bottle, 5), 1))) / w.btg_price) * 100, 2)
             ELSE NULL
           END AS btg_gp_percent,
           w.updated_at
         FROM somm_jr.wines w
         LEFT JOIN somm_jr.suppliers s ON s.id = w.supplier_id
         WHERE w.workspace_id = $1 AND w.is_active = $2
         ORDER BY (w.current_stock <= w.reorder_threshold) DESC, w.wine_name ASC`,
        [workspaceId, !archivedOnly]
      ),
      queryNeon(
        `SELECT id, supplier_name, default_moq, default_credit_terms, contact_whatsapp
         FROM somm_jr.suppliers
         WHERE workspace_id = $1
         ORDER BY supplier_name ASC`,
        [workspaceId]
      ),
    ]);

    return NextResponse.json({
      wines: winesRes.rows,
      suppliers: suppliersRes.rows,
      dropdownOptions: {
        creditTerms: CREDIT_TERMS_OPTIONS,
        categories: CATEGORY_OPTIONS,
        statuses: STATUS_OPTIONS,
      },
    });
  } catch (err) {
    console.error('GET /api/somm-jr/wines error:', err);
    return NextResponse.json({ error: '讀取酒單失敗' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const workspaceId = body?.workspaceId;
    const rows = Array.isArray(body?.rows) ? body.rows : [];

    if (!workspaceId || rows.length === 0) {
      return NextResponse.json(
        { error: '缺少 workspaceId 或匯入資料 rows' },
        { status: 400 }
      );
    }

    await ensureNotesColumn();
    let importedCount = 0;

    for (const row of rows) {
      const wineName = String(row.wine_name || row['酒名'] || '').trim();
      if (!wineName) continue;

      const vintage = String(row.vintage || row['年份'] || 'NV').trim();
      const bottleMl = Number(row.bottle_ml || row['容量'] || 750) || 750;
      const category = CATEGORY_OPTIONS.includes(row.category || row['酒類'])
        ? row.category || row['酒類']
        : 'Red';
      const saleStatus = STATUS_OPTIONS.includes(row.sale_status || row['狀態'])
        ? row.sale_status || row['狀態']
        : 'Active';
      const costPrice = Number(row.cost_price ?? row['入貨價'] ?? 0) || 0;
      const menuPrice = Number(row.menu_price ?? row['餐廳售價'] ?? 0) || 0;
      const supplierName = String(row.supplier_name || row['供應商名稱'] || '').trim();
      const moq = Math.max(1, Number(row.moq ?? row['M.O.Q'] ?? 6) || 6);
      const creditTerms = String(row.credit_terms || row['數期'] || '30 Days').trim();
      const currentStock = Math.max(0, Number(row.current_stock ?? row['現有庫存'] ?? 0) || 0);
      const reorderThreshold = Math.max(0, Number(row.reorder_threshold ?? row['安全紅線'] ?? 3) || 3);
      const suggestedOrderQty = Math.max(1, Number(row.suggested_order_qty ?? row['建議補貨量'] ?? moq) || moq);
      const rawGpbVal = row.glasses_per_bottle ?? row['每支杯數'];
      const hasCsvGpb = rawGpbVal !== undefined && rawGpbVal !== null && String(rawGpbVal).trim() !== '';
      const glassesPerBottleUpdate = hasCsvGpb
        ? Math.min(20, Math.max(1, Math.round(Number(rawGpbVal) || 5)))
        : null;
      const glassesPerBottleInsert = glassesPerBottleUpdate ?? 5;
      const rawBtgVal = row.btg_price ?? row['單杯售價'];
      const hasCsvBtg = rawBtgVal !== undefined && rawBtgVal !== null && String(rawBtgVal).trim() !== '';
      const btgNum = hasCsvBtg ? Number(rawBtgVal) : NaN;
      const btgPrice = Number.isFinite(btgNum) && btgNum > 0 ? Math.round(btgNum * 100) / 100 : null;

      let supplierId = null;
      if (supplierName) {
        const supRes = await queryNeon(
          `INSERT INTO somm_jr.suppliers
             (workspace_id, supplier_name, default_moq, default_credit_terms)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (workspace_id, supplier_name) DO UPDATE SET
             default_moq = EXCLUDED.default_moq,
             default_credit_terms = EXCLUDED.default_credit_terms,
             updated_at = NOW()
           RETURNING id`,
          [workspaceId, supplierName, moq, creditTerms]
        );
        supplierId = supRes.rows[0].id;
      }

      const existingWine = await queryNeon(
        `SELECT id FROM somm_jr.wines
         WHERE workspace_id = $1 AND wine_name = $2 AND COALESCE(vintage, '') = $3
         LIMIT 1`,
        [workspaceId, wineName, vintage]
      );

      if (existingWine.rows.length > 0) {
        await queryNeon(
          `UPDATE somm_jr.wines
           SET supplier_id = $1,
               bottle_ml = $2,
               category = $3,
               sale_status = $4,
               cost_price = $5,
               menu_price = $6,
               moq = $7,
               credit_terms = $8,
               current_stock = $9,
               reorder_threshold = $10,
               suggested_order_qty = $11,
               glasses_per_bottle = COALESCE($12, glasses_per_bottle),
               btg_price = COALESCE($13, btg_price),
               is_active = TRUE
           WHERE id = $14 AND workspace_id = $15`,
          [
            supplierId,
            bottleMl,
            category,
            saleStatus,
            costPrice,
            menuPrice,
            moq,
            creditTerms,
            currentStock,
            reorderThreshold,
            suggestedOrderQty,
            glassesPerBottleUpdate,
            btgPrice,
            existingWine.rows[0].id,
            workspaceId,
          ]
        );
      } else {
        await queryNeon(
          `INSERT INTO somm_jr.wines
             (workspace_id, supplier_id, wine_name, vintage, bottle_ml, category,
              sale_status, cost_price, menu_price, moq, credit_terms,
              current_stock, reorder_threshold, suggested_order_qty, glasses_per_bottle, btg_price, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, TRUE)`,
          [
            workspaceId,
            supplierId,
            wineName,
            vintage,
            bottleMl,
            category,
            saleStatus,
            costPrice,
            menuPrice,
            moq,
            creditTerms,
            currentStock,
            reorderThreshold,
            suggestedOrderQty,
            glassesPerBottleInsert,
            btgPrice,
          ]
        );
      }

      importedCount += 1;
    }

    return NextResponse.json({ success: true, importedCount });
  } catch (err) {
    console.error('POST /api/somm-jr/wines error:', err);
    return NextResponse.json({ error: '匯入酒單失敗' }, { status: 500 });
  }
}

export async function PATCH(request) {
  try {
    const body = await request.json();
    const { id, workspaceId } = body || {};

    if (!id || !workspaceId) {
      return NextResponse.json({ error: '缺少 id 或 workspaceId' }, { status: 400 });
    }

    let resolvedSupplierId = body.supplier_id ?? null;
    const rawNewSupplierName = typeof body.new_supplier_name === 'string' ? body.new_supplier_name.trim() : '';
    if (rawNewSupplierName) {
      const existingSup = await queryNeon(
        `SELECT id FROM somm_jr.suppliers
         WHERE workspace_id = $1 AND LOWER(TRIM(supplier_name)) = LOWER(TRIM($2))
         LIMIT 1`,
        [workspaceId, rawNewSupplierName]
      );
      if (existingSup.rows.length > 0) {
        resolvedSupplierId = existingSup.rows[0].id;
      } else {
        const createdSup = await queryNeon(
          `INSERT INTO somm_jr.suppliers (workspace_id, supplier_name)
           VALUES ($1, $2)
           RETURNING id`,
          [workspaceId, rawNewSupplierName]
        );
        resolvedSupplierId = createdSup.rows[0].id;
      }
    }

        const hasGpbField = Object.prototype.hasOwnProperty.call(body || {}, 'glasses_per_bottle')
      && body.glasses_per_bottle !== null
      && body.glasses_per_bottle !== '';
    const parsedGpb = hasGpbField
      ? Math.min(20, Math.max(1, Math.round(Number(body.glasses_per_bottle) || 5)))
      : null;

    const hasBtgPriceField = Object.prototype.hasOwnProperty.call(body || {}, 'btg_price');
    let parsedBtgPrice = null;
    if (hasBtgPriceField && body.btg_price !== null && body.btg_price !== '') {
      const n = Number(body.btg_price);
      parsedBtgPrice = Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
    }

    await ensureNotesColumn();
    const res = await queryNeon(
      `UPDATE somm_jr.wines
       SET wine_name = COALESCE($1, wine_name),
           vintage = COALESCE($2, vintage),
           bottle_ml = COALESCE($3, bottle_ml),
           category = COALESCE($4, category),
           sale_status = COALESCE($5, sale_status),
           cost_price = COALESCE($6, cost_price),
           menu_price = COALESCE($7, menu_price),
           supplier_id = COALESCE($8, supplier_id),
           moq = COALESCE($9, moq),
           credit_terms = COALESCE($10, credit_terms),
           current_stock = COALESCE($11, current_stock),
           reorder_threshold = COALESCE($12, reorder_threshold),
           suggested_order_qty = COALESCE($13, suggested_order_qty),
           is_active = COALESCE($14, is_active),
           notes = COALESCE($15, notes),
           glasses_per_bottle = COALESCE($16, glasses_per_bottle),
           btg_price = CASE WHEN $17::boolean THEN $18::numeric ELSE btg_price END
       WHERE id = $19 AND workspace_id = $20
       RETURNING *`,
      [
        body.wine_name ?? null,
        body.vintage ?? null,
        body.bottle_ml ?? null,
        body.category ?? null,
        body.sale_status ?? null,
        body.cost_price ?? null,
        body.menu_price ?? null,
        resolvedSupplierId,
        body.moq ?? null,
        body.credit_terms ?? null,
        body.current_stock ?? null,
        body.reorder_threshold ?? null,
        body.suggested_order_qty ?? null,
        typeof body.is_active === 'boolean' ? body.is_active : null,
        typeof body.notes === 'string' ? body.notes : null,
        parsedGpb,
        hasBtgPriceField,
        parsedBtgPrice,
        id,
        workspaceId,
      ]
    );

    if (res.rows.length === 0) {
      return NextResponse.json({ error: '找不到對應酒款' }, { status: 404 });
    }

    return NextResponse.json({ wine: res.rows[0] });
  } catch (err) {
    console.error('PATCH /api/somm-jr/wines error:', err);
    return NextResponse.json({ error: '更新酒款失敗' }, { status: 500 });
  }
}