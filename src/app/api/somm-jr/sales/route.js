import { NextResponse } from 'next/server';
import { dbPool, queryNeon } from '@/lib/neon';

function toNum(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function round2(v) {
  return Math.round(toNum(v, 0) * 100) / 100;
}

function clampGpb(v) {
  const n = Math.round(toNum(v, 5));
  if (!Number.isFinite(n) || n < 1) return 5;
  return Math.min(20, n);
}

function stockToTotalGlasses(stock, gpb) {
  return Math.max(0, Math.round(toNum(stock, 0) * gpb));
}

function formatStockLabel(stock, gpb) {
  const total = stockToTotalGlasses(stock, gpb);
  const full = Math.floor(total / gpb);
  const rem = total % gpb;
  if (rem === 0) return `${full} 支`;
  if (full === 0) return `${rem} 杯`;
  return `${full} 支 + ${rem} 杯`;
}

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

let btgSchemaReady = false;
async function ensureBtgSchema() {
  if (btgSchemaReady) return;
  try {
    await queryNeon(
      `ALTER TABLE somm_jr.wines
         ADD COLUMN IF NOT EXISTS glasses_per_bottle INTEGER NOT NULL DEFAULT 5,
         ADD COLUMN IF NOT EXISTS btg_price NUMERIC(12,2) DEFAULT NULL`
    );
  } catch (e) {
    console.warn('ensureBtgSchema wines columns skipped:', e?.message);
  }

  try {
    const checkRes = await queryNeon(
      `SELECT pg_get_constraintdef(c.oid) AS def
       FROM pg_constraint c
       JOIN pg_namespace n ON n.oid = c.connamespace
       WHERE n.nspname = 'somm_jr'
         AND c.conname = 'stock_movements_movement_type_check'
       LIMIT 1`
    );
    const currentDef = String(checkRes.rows[0]?.def || '');
    if (checkRes.rows.length === 0 || !currentDef.includes('wastage_clear')) {
      await queryNeon(
        `ALTER TABLE somm_jr.stock_movements
           DROP CONSTRAINT IF EXISTS stock_movements_movement_type_check,
           ADD CONSTRAINT stock_movements_movement_type_check
           CHECK (movement_type = ANY (ARRAY['invoice_in'::text, 'manual_sale'::text, 'stocktake_adjust'::text, 'wastage_clear'::text]))`
      );
    }
  } catch (e) {
    console.warn('ensureBtgSchema constraint update skipped:', e?.message);
  }

  btgSchemaReady = true;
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

    await ensureBtgSchema();

    const [res, metaRes] = await Promise.all([
      queryNeon(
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
      ),
      queryNeon(
        `SELECT id, glasses_per_bottle, btg_price, sale_status
         FROM somm_jr.wines
         WHERE workspace_id = $1`,
        [workspaceId]
      ).catch(() => ({ rows: [] })),
    ]);

    const wineMetaMap = new Map(metaRes.rows.map((r) => [String(r.id), r]));

    const items = res.rows.map((row) => {
      const meta = wineMetaMap.get(String(row.wine_id));
      const gpb = clampGpb(meta?.glasses_per_bottle);
      const btgPrice = meta?.btg_price !== null && meta?.btg_price !== undefined ? Number(meta.btg_price) : null;
      const costPrice = Number(row.cost_price || 0);
      const btgCostPerGlass = gpb > 0 && costPrice > 0 ? round2(costPrice / gpb) : null;
      const btgProfitPerGlass = btgPrice && btgPrice > 0 && btgCostPerGlass !== null ? round2(btgPrice - btgCostPerGlass) : null;
      const btgGpPercent = btgPrice && btgPrice > 0 && btgCostPerGlass !== null
        ? round2(((btgPrice - btgCostPerGlass) / btgPrice) * 100)
        : null;

      const menuPrice = Number(row.menu_price || 0);
      const isMissingPrice = menuPrice <= 0;
      return {
        ...row,
        glasses_per_bottle: gpb,
        btg_price: btgPrice,
        btg_cost_per_glass: btgCostPerGlass,
        btg_profit_per_glass: btgProfitPerGlass,
        btg_gp_percent: btgGpPercent,
        sale_status: meta?.sale_status || 'Active',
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
           COALESCE(SUM(CASE WHEN sm.qty_delta < 0 THEN ABS(sm.qty_delta) * COALESCE(NULLIF(sm.unit_price_snapshot, 0), NULLIF(w.menu_price, 0), 0) ELSE 0 END), 0)::numeric AS revenue,
           COALESCE(SUM(CASE WHEN sm.qty_delta < 0 THEN ABS(sm.qty_delta) * (COALESCE(NULLIF(sm.unit_price_snapshot, 0), NULLIF(w.menu_price, 0), 0) - COALESCE(NULLIF(sm.unit_cost_snapshot, 0), NULLIF(w.cost_price, 0), 0)) ELSE 0 END), 0)::numeric AS profit
         FROM somm_jr.stock_movements sm
         LEFT JOIN somm_jr.wines w ON w.id = sm.wine_id
         WHERE sm.workspace_id = $1
           AND sm.qty_delta < 0
           AND sm.movement_type <> 'wastage_clear'
         GROUP BY DATE_TRUNC('month', sm.occurred_at)
         ORDER BY DATE_TRUNC('month', sm.occurred_at) ASC`,
        [workspaceId]
      );
      monthly = monthlyRes.rows.map((r) => ({
        month: r.month,
        bottlesSold: round2(r.bottles_sold),
        revenue: round2(r.revenue),
        profit: round2(r.profit),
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
           COALESCE(SUM(CASE WHEN sm.qty_delta < 0 THEN ABS(sm.qty_delta) * (COALESCE(NULLIF(sm.unit_price_snapshot, 0), NULLIF(w.menu_price, 0), 0) - COALESCE(NULLIF(sm.unit_cost_snapshot, 0), NULLIF(w.cost_price, 0), 0)) ELSE 0 END), 0)::numeric AS total_gross_profit
         FROM somm_jr.stock_movements sm
         LEFT JOIN somm_jr.wines w ON w.id = sm.wine_id
         WHERE sm.workspace_id = $1
           AND sm.qty_delta < 0
           AND sm.movement_type <> 'wastage_clear'
         GROUP BY DATE_TRUNC('month', sm.occurred_at), sm.wine_id`,
        [workspaceId]
      );
      monthlyByWine = byWineRes.rows.map((r) => ({
        month: r.month,
        wine_id: r.wine_id,
        sold_bottles: round2(r.sold_bottles),
        total_gross_profit: round2(r.total_gross_profit),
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
           AND movement_type <> 'wastage_clear'
           AND occurred_at >= NOW() - INTERVAL '30 days'
         GROUP BY wine_id`,
        [workspaceId]
      );
      for (const r of velRes.rows) {
        velocity30d[String(r.wine_id)] = round2(r.sold_30d);
      }
    } catch (e) {
      console.warn('velocity30d query skipped:', e?.message);
      velocity30d = {};
    }

    let wastageSummary = {
      clearCount30d: 0,
      bottles30d: 0,
      cost30d: 0,
      clearCountAll: 0,
      bottlesAll: 0,
      costAll: 0,
    };
    try {
      const wasteRes = await queryNeon(
        `SELECT
           COUNT(*) FILTER (WHERE occurred_at >= NOW() - INTERVAL '30 days')::int AS cnt_30d,
           COALESCE(SUM(ABS(qty_delta)) FILTER (WHERE occurred_at >= NOW() - INTERVAL '30 days'), 0)::numeric AS btl_30d,
           COALESCE(SUM(ABS(qty_delta) * COALESCE(NULLIF(unit_cost_snapshot, 0), 0)) FILTER (WHERE occurred_at >= NOW() - INTERVAL '30 days'), 0)::numeric AS cost_30d,
           COUNT(*)::int AS cnt_all,
           COALESCE(SUM(ABS(qty_delta)), 0)::numeric AS btl_all,
           COALESCE(SUM(ABS(qty_delta) * COALESCE(NULLIF(unit_cost_snapshot, 0), 0)), 0)::numeric AS cost_all
         FROM somm_jr.stock_movements
         WHERE workspace_id = $1
           AND movement_type = 'wastage_clear'
           AND qty_delta < 0`,
        [workspaceId]
      );
      const wr = wasteRes.rows[0] || {};
      wastageSummary = {
        clearCount30d: Number(wr.cnt_30d || 0),
        bottles30d: round2(wr.btl_30d),
        cost30d: round2(wr.cost_30d),
        clearCountAll: Number(wr.cnt_all || 0),
        bottlesAll: round2(wr.btl_all),
        costAll: round2(wr.cost_all),
      };
    } catch (e) {
      console.warn('wastageSummary query skipped:', e?.message);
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
             COALESCE(SUM(CASE WHEN qty_delta < 0 AND movement_type <> 'wastage_clear' THEN ABS(qty_delta) ELSE 0 END), 0)::numeric AS sold_total,
             COALESCE(SUM(CASE WHEN qty_delta < 0 AND movement_type <> 'wastage_clear' AND occurred_at >= NOW() - INTERVAL '30 days' THEN ABS(qty_delta) ELSE 0 END), 0)::numeric AS sold_30d,
             COALESCE(SUM(CASE WHEN qty_delta < 0 AND movement_type <> 'wastage_clear' AND occurred_at >= NOW() - INTERVAL '60 days' THEN ABS(qty_delta) ELSE 0 END), 0)::numeric AS sold_60d,
             COALESCE(SUM(CASE WHEN qty_delta < 0 AND movement_type <> 'wastage_clear' AND occurred_at >= NOW() - INTERVAL '90 days' THEN ABS(qty_delta) ELSE 0 END), 0)::numeric AS sold_90d,
             MAX(CASE WHEN qty_delta < 0 AND movement_type <> 'wastage_clear' THEN occurred_at ELSE NULL END) AS last_sale_at,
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
           COALESCE(w.glasses_per_bottle, 5)::int AS glasses_per_bottle,
           w.btg_price,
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
        const gpb = clampGpb(r.glasses_per_bottle);
        const btgPrice = r.btg_price !== null && r.btg_price !== undefined ? Number(r.btg_price) : null;
        const lockedValue = round2(stockQty * unitCost);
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
          glasses_per_bottle: gpb,
          btg_price: btgPrice,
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

      totalInventoryCost = round2(totalInventoryCost);
      staleValue = round2(staleValue);
      watchValue = round2(watchValue);

      deadStock = {
        thresholdDays: deadDays,
        totalInventoryCost,
        totalInventoryBottles: round2(totalInventoryBottles),
        staleCount,
        staleBottles: round2(staleBottles),
        staleValue,
        watchCount,
        watchBottles: round2(watchBottles),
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

    return NextResponse.json({
      summary,
      items,
      monthly,
      monthlyByWine,
      velocity30d,
      wastageSummary,
      deadStock,
    });
  } catch (err) {
    console.error('GET /api/somm-jr/sales error:', err);
    return NextResponse.json({ error: '讀取利潤報表失敗' }, { status: 500 });
  }
}

export async function POST(request) {
  await ensureBtgSchema();
  const client = await dbPool.connect();
  try {
    const body = await request.json();
    const {
      workspaceId,
      wineId,
      mode = 'deduct', // 'deduct' | 'stocktake' | 'clear_opened'
      unit = 'bottle', // 'bottle' | 'glass'
      bottlesSold,
      glassesSold,
      countedStock,
      countedBottles,
      countedGlasses,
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
      `SELECT id, wine_name, current_stock, cost_price, menu_price,
              COALESCE(glasses_per_bottle, 5) AS glasses_per_bottle,
              btg_price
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
    const costPrice = Number(wine.cost_price || 0);
    const menuPrice = Number(wine.menu_price || 0);
    const gpb = clampGpb(wine.glasses_per_bottle);
    const btgPrice = wine.btg_price !== null && wine.btg_price !== undefined ? Number(wine.btg_price) : 0;

    let qtyDeltaBottles = 0;
    let nextStock = prevStock;
    let movementType = 'manual_sale';
    let priceSnapshot = menuPrice;
    let finalNote = note;
    let missingMenuPrice = menuPrice <= 0;
    let estimatedGrossProfit = null;
    let extraMeta = {};

    if (mode === 'clear_opened') {
      const prevTotalGlasses = stockToTotalGlasses(prevStock, gpb);
      const fullBottles = Math.floor(prevTotalGlasses / gpb);
      const remGlasses = prevTotalGlasses % gpb;

      if (remGlasses === 0) {
        await client.query('ROLLBACK');
        return NextResponse.json(
          { error: '目前沒有已開瓶的餘杯需要報損' },
          { status: 400 }
        );
      }

      nextStock = fullBottles;
      qtyDeltaBottles = round2(Math.max(0, prevStock - nextStock));
      movementType = 'wastage_clear';
      priceSnapshot = 0;
      missingMenuPrice = false;
      estimatedGrossProfit = 0;
      const wastageCost = round2(qtyDeltaBottles * costPrice);
      finalNote = note || `清空開瓶報損（${remGlasses}/${gpb} 杯）`;
      extraMeta = {
        wastedGlasses: remGlasses,
        wastedBottles: qtyDeltaBottles,
        wastageCost,
      };
    } else if (mode === 'stocktake') {
      if (countedGlasses !== undefined && countedGlasses !== null && countedGlasses !== '') {
        const fullBtl = Math.max(0, Math.round(toNum(countedBottles ?? 0, 0)));
        const remGls = Math.max(0, Math.round(toNum(countedGlasses, 0)));
        nextStock = round2((fullBtl * gpb + remGls) / gpb);
      } else {
        nextStock = Math.max(0, round2(toNum(countedStock ?? 0, 0)));
      }
      qtyDeltaBottles = Math.max(0, round2(prevStock - nextStock));
      movementType = 'stocktake_adjust';
      if (menuPrice > 0) {
        estimatedGrossProfit = round2(qtyDeltaBottles * (menuPrice - costPrice));
      }
      finalNote = note || `盤點反推銷量（${formatStockLabel(prevStock, gpb)} → ${formatStockLabel(nextStock, gpb)}）`;
    } else if (unit === 'glass') {
      const rawGlassQty = glassesSold ?? bottlesSold ?? 1;
      const glassQty = Math.max(1, Math.round(toNum(rawGlassQty, 1)));
      const prevTotalGlasses = stockToTotalGlasses(prevStock, gpb);
      const nextTotalGlasses = Math.max(0, prevTotalGlasses - glassQty);
      nextStock = round2(nextTotalGlasses / gpb);
      qtyDeltaBottles = Math.max(0.01, round2(glassQty / gpb));
      movementType = 'manual_sale';

      if (btgPrice > 0) {
        priceSnapshot = round2(btgPrice * gpb);
        missingMenuPrice = false;
        const glassCost = costPrice / gpb;
        estimatedGrossProfit = round2(glassQty * (btgPrice - glassCost));
      } else if (menuPrice > 0) {
        priceSnapshot = menuPrice;
        missingMenuPrice = false;
        estimatedGrossProfit = round2(qtyDeltaBottles * (menuPrice - costPrice));
      } else {
        priceSnapshot = 0;
        missingMenuPrice = true;
        estimatedGrossProfit = null;
      }

      finalNote = note || `BTG 杯賣 ${glassQty} 杯（${gpb} 杯/支）`;
      extraMeta = {
        unit: 'glass',
        glassesSold: glassQty,
      };
    } else {
      qtyDeltaBottles = Math.max(0.01, round2(toNum(bottlesSold ?? 0, 0)));
      nextStock = Math.max(0, round2(prevStock - qtyDeltaBottles));
      movementType = 'manual_sale';
      priceSnapshot = menuPrice;
      if (menuPrice > 0) {
        estimatedGrossProfit = round2(qtyDeltaBottles * (menuPrice - costPrice));
      }
      finalNote = note || `手動扣減 ${qtyDeltaBottles} 支`;
      extraMeta = {
        unit: 'bottle',
      };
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
        -qtyDeltaBottles,
        costPrice,
        priceSnapshot,
        finalNote,
      ]
    );

    await client.query('COMMIT');

    return NextResponse.json({
      success: true,
      mode,
      previousStock: prevStock,
      currentStock: nextStock,
      glassesPerBottle: gpb,
      previousLabel: formatStockLabel(prevStock, gpb),
      currentLabel: formatStockLabel(nextStock, gpb),
      soldQty: movementType === 'wastage_clear' ? 0 : qtyDeltaBottles,
      missingMenuPrice,
      estimatedGrossProfit,
      ...extraMeta,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('POST /api/somm-jr/sales error:', err);
    return NextResponse.json({ error: err?.message || '記錄銷量或報損失敗' }, { status: 500 });
  } finally {
    client.release();
  }
}
