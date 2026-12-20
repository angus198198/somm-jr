import { NextResponse } from 'next/server';
import { dbPool, queryNeon } from '@/lib/neon';

function calcDaysSince(value, nowMs) {
  if (!value) return null;
  const ts = new Date(value).getTime();
  if (!Number.isFinite(ts)) return null;
  return Math.max(0, Math.floor((nowMs - ts) / 86400000));
}

function pickLatestDate(a, b) {
  const ta = a ? new Date(a).getTime() : NaN;
  const tb = b ? new Date(b).getTime() : NaN;
  const okA = Number.isFinite(ta);
  const okB = Number.isFinite(tb);
  if (okA && okB) return ta >= tb ? new Date(ta).toISOString() : new Date(tb).toISOString();
  if (okA) return new Date(ta).toISOString();
  if (okB) return new Date(tb).toISOString();
  return null;
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const workspaceId = searchParams.get('workspaceId');
    const rawDeadDays = Number(searchParams.get('deadDays'));
    const deadDays = Number.isFinite(rawDeadDays) && rawDeadDays >= 7
      ? Math.min(Math.round(rawDeadDays), 365)
      : 30;

    if (!workspaceId) {
      return NextResponse.json({ error: '缺少 workspaceId' }, { status: 400 });
    }

    const res = await queryNeon(
      `SELECT
         wine_id,
         workspace_id,
         restaurant_name,
         wine_name,
         vintage,
         supplier_name,
         moq,
         credit_terms,
         cost_price,
         menu_price,
         profit_per_bottle,
         gp_percent,
         sold_bottles,
         total_gross_profit,
         current_stock,
         reorder_threshold,
         is_red_alert,
         stock_status
       FROM somm_jr.v_wine_profit_and_alerts
       WHERE workspace_id = $1
       ORDER BY
         CASE WHEN COALESCE(menu_price, 0) > 0 THEN 0 ELSE 1 END ASC,
         total_gross_profit DESC,
         wine_name ASC`,
      [workspaceId]
    );

    const items = res.rows.map((row) => {
      const menuPrice = Number(row.menu_price || 0);
      const isMissingPrice = menuPrice <= 0;
      return {
        ...row,
        is_missing_price: isMissingPrice,
        profit_per_bottle: isMissingPrice ? null : row.profit_per_bottle,
        gp_percent: isMissingPrice ? null : row.gp_percent,
        total_gross_profit: isMissingPrice ? 0 : Number(row.total_gross_profit || 0),
      };
    });

    const summary = items.reduce(
      (acc, row) => {
        const sold = Number(row.sold_bottles || 0);
        acc.totalSoldBottles += sold;
        if (!row.is_missing_price) {
          acc.totalGrossProfit += Number(row.total_gross_profit || 0);
        } else if (sold > 0) {
          acc.missingPriceSoldCount += 1;
        }
        if (row.is_red_alert) acc.redAlertCount += 1;
        return acc;
      },
      {
        totalSoldBottles: 0,
        totalGrossProfit: 0,
        redAlertCount: 0,
        missingPriceSoldCount: 0,
      }
    );

    let monthly = [];
    try {
      const monthlyRes = await queryNeon(
        `SELECT
           TO_CHAR(DATE_TRUNC('month', sm.occurred_at), 'YYYY-MM') AS month,
           COALESCE(SUM(CASE WHEN sm.qty_delta < 0 THEN ABS(sm.qty_delta) ELSE 0 END), 0)::numeric AS bottles_sold,
           COALESCE(SUM(CASE WHEN sm.qty_delta < 0 THEN ABS(sm.qty_delta) * COALESCE(w.menu_price, sm.unit_price_snapshot, 0) ELSE 0 END), 0)::numeric AS revenue,
           COALESCE(SUM(CASE WHEN sm.qty_delta < 0 THEN ABS(sm.qty_delta) * (COALESCE(w.menu_price, sm.unit_price_snapshot, 0) - COALESCE(w.cost_price, sm.unit_cost_snapshot, 0)) ELSE 0 END), 0)::numeric AS profit
         FROM somm_jr.stock_movements sm
         LEFT JOIN somm_jr.wines w ON w.id = sm.wine_id
         WHERE sm.workspace_id = $1
           AND sm.qty_delta < 0
         GROUP BY DATE_TRUNC('month', sm.occurred_at)
         ORDER BY DATE_TRUNC('month', sm.occurred_at) ASC`,
        [workspaceId]
      );
      monthly = monthlyRes.rows.map((r) => ({
        month: r.month,
        bottlesSold: Number(r.bottles_sold || 0),
        revenue: Number(r.revenue || 0),
        profit: Number(r.profit || 0),
      }));
    } catch (e) {
      console.warn('monthly profit query skipped:', e?.message);
      monthly = [];
    }

    let monthlyByWine = [];
    try {
      const byWineRes = await queryNeon(
        `SELECT
           TO_CHAR(DATE_TRUNC('month', sm.occurred_at), 'YYYY-MM') AS month,
           sm.wine_id,
           COALESCE(SUM(CASE WHEN sm.qty_delta < 0 THEN ABS(sm.qty_delta) ELSE 0 END), 0)::numeric AS sold_bottles,
           COALESCE(SUM(CASE WHEN sm.qty_delta < 0 THEN ABS(sm.qty_delta) * (COALESCE(w.menu_price, sm.unit_price_snapshot, 0) - COALESCE(w.cost_price, sm.unit_cost_snapshot, 0)) ELSE 0 END), 0)::numeric AS total_gross_profit
         FROM somm_jr.stock_movements sm
         LEFT JOIN somm_jr.wines w ON w.id = sm.wine_id
         WHERE sm.workspace_id = $1
           AND sm.qty_delta < 0
         GROUP BY DATE_TRUNC('month', sm.occurred_at), sm.wine_id`,
        [workspaceId]
      );
      monthlyByWine = byWineRes.rows.map((r) => ({
        month: r.month,
        wine_id: r.wine_id,
        sold_bottles: Number(r.sold_bottles || 0),
        total_gross_profit: Number(r.total_gross_profit || 0),
      }));
    } catch (e) {
      console.warn('monthlyByWine query skipped:', e?.message);
      monthlyByWine = [];
    }

    let velocity30d = {};
    try {
      const velRes = await queryNeon(
        `SELECT
           wine_id,
           COALESCE(SUM(ABS(qty_delta)), 0)::numeric AS sold_30d
         FROM somm_jr.stock_movements
         WHERE workspace_id = $1
           AND qty_delta < 0
           AND occurred_at >= NOW() - INTERVAL '30 days'
         GROUP BY wine_id`,
        [workspaceId]
      );
      for (const r of velRes.rows) {
        velocity30d[String(r.wine_id)] = Number(r.sold_30d || 0);
      }
    } catch (e) {
      console.warn('velocity30d query skipped:', e?.message);
      velocity30d = {};
    }

    let deadStock = {
      thresholdDays: deadDays,
      totalInventoryCost: 0,
      totalInventoryBottles: 0,
      staleCount: 0,
      staleBottles: 0,
      staleValue: 0,
      watchCount: 0,
      watchBottles: 0,
      watchValue: 0,
      zeroSaleMissingCostCount: 0,
      staleSharePct: 0,
      items: [],
    };
    try {
      const dsRes = await queryNeon(
        `WITH move_stats AS (
           SELECT
             wine_id,
             COALESCE(SUM(CASE WHEN qty_delta < 0 THEN ABS(qty_delta) ELSE 0 END), 0)::numeric AS sold_total,
             COALESCE(SUM(CASE WHEN qty_delta < 0 AND occurred_at >= NOW() - INTERVAL '30 days' THEN ABS(qty_delta) ELSE 0 END), 0)::numeric AS sold_30d,
             COALESCE(SUM(CASE WHEN qty_delta < 0 AND occurred_at >= NOW() - INTERVAL '60 days' THEN ABS(qty_delta) ELSE 0 END), 0)::numeric AS sold_60d,
             COALESCE(SUM(CASE WHEN qty_delta < 0 AND occurred_at >= NOW() - INTERVAL '90 days' THEN ABS(qty_delta) ELSE 0 END), 0)::numeric AS sold_90d,
             MAX(CASE WHEN qty_delta < 0 THEN occurred_at ELSE NULL END) AS last_sale_at,
             MAX(CASE WHEN qty_delta > 0 THEN occurred_at ELSE NULL END) AS last_in_move_at
           FROM somm_jr.stock_movements
           WHERE workspace_id = $1
           GROUP BY wine_id
         ),
         inv_stats AS (
           SELECT
             ii.wine_id,
             MAX(i.invoice_date::timestamptz) AS last_invoice_at
           FROM somm_jr.invoice_items ii
           INNER JOIN somm_jr.purchase_invoices i ON i.id = ii.invoice_id
           WHERE i.workspace_id = $1
             AND COALESCE(ii.bottle_qty, 0) > 0
           GROUP BY ii.wine_id
         )
         SELECT
           w.id AS wine_id,
           w.wine_name,
           w.vintage,
           w.category,
           w.sale_status,
           COALESCE(s.supplier_name, '未指定供應商') AS supplier_name,
           COALESCE(w.current_stock, 0)::numeric AS current_stock,
           COALESCE(w.cost_price, 0)::numeric AS cost_price,
           COALESCE(w.menu_price, 0)::numeric AS menu_price,
           COALESCE(ms.sold_total, 0)::numeric AS sold_total,
           COALESCE(ms.sold_30d, 0)::numeric AS sold_30d,
           COALESCE(ms.sold_60d, 0)::numeric AS sold_60d,
           COALESCE(ms.sold_90d, 0)::numeric AS sold_90d,
           ms.last_sale_at,
           ms.last_in_move_at,
           ivs.last_invoice_at
         FROM somm_jr.wines w
         LEFT JOIN somm_jr.suppliers s ON s.id = w.supplier_id
         LEFT JOIN move_stats ms ON ms.wine_id = w.id
         LEFT JOIN inv_stats ivs ON ivs.wine_id = w.id
         WHERE w.workspace_id = $1
           AND w.is_active = TRUE
           AND COALESCE(w.current_stock, 0) > 0
         ORDER BY (COALESCE(w.current_stock, 0) * COALESCE(w.cost_price, 0)) DESC, w.wine_name ASC`,
        [workspaceId]
      );

      const nowMs = Date.now();
      let totalInventoryCost = 0;
      let totalInventoryBottles = 0;
      let staleCount = 0;
      let staleBottles = 0;
      let staleValue = 0;
      let watchCount = 0;
      let watchBottles = 0;
      let watchValue = 0;
      let zeroSaleMissingCostCount = 0;

      const stockItems = dsRes.rows.map((r) => {
        const stockQty = Number(r.current_stock || 0);
        const unitCost = Number(r.cost_price || 0);
        const menuPrice = Number(r.menu_price || 0);
        const lockedValue = Math.round(stockQty * unitCost * 100) / 100;
        const sold30d = Number(r.sold_30d || 0);
        const sold60d = Number(r.sold_60d || 0);
        const sold90d = Number(r.sold_90d || 0);
        const soldTotal = Number(r.sold_total || 0);
        const lastSaleAt = r.last_sale_at ? new Date(r.last_sale_at).toISOString() : null;
        const lastRestockAt = pickLatestDate(r.last_in_move_at, r.last_invoice_at);
        const daysSinceSale = calcDaysSince(lastSaleAt, nowMs);
        const daysSinceRestock = calcDaysSince(lastRestockAt, nowMs);
        const gpPct = menuPrice > 0 && unitCost > 0
          ? Math.round(((menuPrice - unitCost) / menuPrice) * 100)
          : null;

        totalInventoryCost += lockedValue;
        totalInventoryBottles += stockQty;

        const soldInDefault = deadDays >= 90 ? sold90d : deadDays >= 60 ? sold60d : sold30d;
        const isStaleDefault =
          soldInDefault <= 0 &&
          ((daysSinceSale !== null && daysSinceSale >= deadDays) ||
            (daysSinceSale === null && daysSinceRestock !== null && daysSinceRestock >= deadDays));
        const isWatchDefault = soldInDefault <= 0 && !isStaleDefault;

        if (isStaleDefault) {
          staleCount += 1;
          staleBottles += stockQty;
          staleValue += lockedValue;
        } else if (isWatchDefault) {
          watchCount += 1;
          watchBottles += stockQty;
          watchValue += lockedValue;
        }
        if ((isStaleDefault || isWatchDefault) && unitCost <= 0) {
          zeroSaleMissingCostCount += 1;
        }

        return {
          wine_id: r.wine_id,
          wine_name: r.wine_name,
          vintage: r.vintage,
          category: r.category,
          sale_status: r.sale_status || 'Active',
          supplier_name: r.supplier_name,
          current_stock: stockQty,
          cost_price: unitCost,
          menu_price: menuPrice,
          gp_percent: gpPct,
          locked_value: lockedValue,
          missing_cost: unitCost <= 0,
          sold_total: soldTotal,
          sold_30d: sold30d,
          sold_60d: sold60d,
          sold_90d: sold90d,
          last_sale_at: lastSaleAt,
          last_restock_at: lastRestockAt,
          days_since_sale: daysSinceSale,
          days_since_restock: daysSinceRestock,
        };
      });

      totalInventoryCost = Math.round(totalInventoryCost * 100) / 100;
      staleValue = Math.round(staleValue * 100) / 100;
      watchValue = Math.round(watchValue * 100) / 100;

      deadStock = {
        thresholdDays: deadDays,
        totalInventoryCost,
        totalInventoryBottles: Math.round(totalInventoryBottles * 100) / 100,
        staleCount,
        staleBottles: Math.round(staleBottles * 100) / 100,
        staleValue,
        watchCount,
        watchBottles: Math.round(watchBottles * 100) / 100,
        watchValue,
        zeroSaleMissingCostCount,
        staleSharePct: totalInventoryCost > 0
          ? Math.round((staleValue / totalInventoryCost) * 1000) / 10
          : 0,
        items: stockItems,
      };
    } catch (e) {
      console.warn('deadStock query skipped:', e?.message);
    }

    return NextResponse.json({ summary, items, monthly, monthlyByWine, velocity30d, deadStock });
  } catch (err) {
    console.error('GET /api/somm-jr/sales error:', err);
    return NextResponse.json({ error: '讀取利潤報表失敗' }, { status: 500 });
  }
}

export async function POST(request) {
  const client = await dbPool.connect();
  try {
    const body = await request.json();
    const {
      workspaceId,
      wineId,
      mode = 'deduct', // 'deduct' 逐支/逐杯扣減 | 'stocktake' 盤點反推
      bottlesSold,
      countedStock,
      note = null,
    } = body || {};

    if (!workspaceId || !wineId) {
      return NextResponse.json(
        { error: '缺少 workspaceId 或 wineId' },
        { status: 400 }
      );
    }

    await client.query('BEGIN');
    await client.query('SET search_path TO somm_jr, public');

    const wineRes = await client.query(
      `SELECT id, current_stock, cost_price, menu_price
       FROM somm_jr.wines
       WHERE id = $1 AND workspace_id = $2
       FOR UPDATE`,
      [wineId, workspaceId]
    );

    if (wineRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return NextResponse.json({ error: '找不到對應酒款' }, { status: 404 });
    }

    const wine = wineRes.rows[0];
    const prevStock = Number(wine.current_stock || 0);

    let soldQty = 0;
    let nextStock = prevStock;
    let movementType = 'manual_sale';

    if (mode === 'stocktake') {
      const actual = Math.max(0, Number(countedStock ?? 0) || 0);
      soldQty = Math.max(0, Number((prevStock - actual).toFixed(2)));
      nextStock = actual;
      movementType = 'stocktake_adjust';
    } else {
      soldQty = Math.max(0.01, Number(bottlesSold ?? 0) || 0);
      nextStock = Math.max(0, Number((prevStock - soldQty).toFixed(2)));
      movementType = 'manual_sale';
    }

    await client.query(
      `UPDATE somm_jr.wines
       SET current_stock = $1
       WHERE id = $2 AND workspace_id = $3`,
      [nextStock, wineId, workspaceId]
    );

    await client.query(
      `INSERT INTO somm_jr.stock_movements
         (workspace_id, wine_id, movement_type, qty_delta, unit_cost_snapshot, unit_price_snapshot, note)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        workspaceId,
        wineId,
        movementType,
        -soldQty,
        wine.cost_price,
        wine.menu_price,
        note || (mode === 'stocktake' ? '盤點反推銷量' : '手動輸入銷量'),
      ]
    );

    await client.query('COMMIT');

    const menuPrice = Number(wine.menu_price || 0);
    const hasPrice = menuPrice > 0;
    const unitProfit = hasPrice ? menuPrice - Number(wine.cost_price || 0) : null;

    return NextResponse.json({
      success: true,
      previousStock: prevStock,
      currentStock: nextStock,
      soldQty,
      missingMenuPrice: !hasPrice,
      estimatedGrossProfit: hasPrice ? Number((soldQty * unitProfit).toFixed(2)) : null,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('POST /api/somm-jr/sales error:', err);
    return NextResponse.json({ error: '記錄銷量失敗' }, { status: 500 });
  } finally {
    client.release();
  }
}
