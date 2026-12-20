import { NextResponse } from 'next/server';
import { queryNeon } from '@/lib/neon';

function buildWhatsAppUrl(phone, text) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return null;
  const normalized = digits.length === 8 ? `852${digits}` : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

async function ensureSupplierMoqColumns() {
  try {
    await queryNeon(
      `ALTER TABLE somm_jr.suppliers
         ADD COLUMN IF NOT EXISTS moq_type VARCHAR(16) DEFAULT 'bottles',
         ADD COLUMN IF NOT EXISTS moq_value NUMERIC(12,2) DEFAULT NULL`
    );
  } catch {
    // ignore if already exists or read-only
  }
}

async function fetchPriceCreepAlerts(workspaceId, minPct = 0.5) {
  try {
    const res = await queryNeon(
      `WITH invoice_wine_prices AS (
         SELECT
           ii.wine_id,
           i.id AS invoice_id,
           i.invoice_number,
           i.invoice_date,
           i.created_at,
           COALESCE(s.supplier_name, '未指定供應商') AS supplier_name,
           w.wine_name,
           w.vintage,
           ROUND((SUM(ii.unit_cost::numeric * ii.bottle_qty::numeric) / NULLIF(SUM(ii.bottle_qty::numeric), 0))::numeric, 2) AS unit_cost,
           SUM(ii.bottle_qty::numeric) AS bottle_qty
         FROM somm_jr.invoice_items ii
         INNER JOIN somm_jr.purchase_invoices i ON i.id = ii.invoice_id
         INNER JOIN somm_jr.wines w ON w.id = ii.wine_id
         LEFT JOIN somm_jr.suppliers s ON s.id = i.supplier_id
         WHERE i.workspace_id = $1
           AND w.workspace_id = $1
           AND w.is_active = TRUE
           AND COALESCE(ii.unit_cost, 0) > 0
           AND COALESCE(ii.bottle_qty, 0) > 0
         GROUP BY
           ii.wine_id,
           i.id,
           i.invoice_number,
           i.invoice_date,
           i.created_at,
           s.supplier_name,
           w.wine_name,
           w.vintage
         HAVING SUM(ii.bottle_qty::numeric) > 0
       ),
       ranked AS (
         SELECT
           *,
           ROW_NUMBER() OVER (
             PARTITION BY wine_id
             ORDER BY invoice_date DESC, created_at DESC, invoice_id DESC
           ) AS rn
         FROM invoice_wine_prices
       )
       SELECT
         curr.wine_id,
         curr.wine_name,
         curr.vintage,
         curr.invoice_id AS latest_invoice_id,
         curr.invoice_number AS latest_invoice_number,
         curr.invoice_date::text AS latest_invoice_date,
         curr.supplier_name AS latest_supplier_name,
         curr.unit_cost AS new_unit_cost,
         curr.bottle_qty AS latest_bottle_qty,
         prev.invoice_id AS prev_invoice_id,
         prev.invoice_number AS prev_invoice_number,
         prev.invoice_date::text AS prev_invoice_date,
         prev.supplier_name AS prev_supplier_name,
         prev.unit_cost AS old_unit_cost,
         ROUND((curr.unit_cost - prev.unit_cost)::numeric, 2) AS diff_amount,
         ROUND((((curr.unit_cost - prev.unit_cost) / NULLIF(prev.unit_cost, 0)) * 100)::numeric, 1) AS diff_pct,
         ROUND(((curr.unit_cost - prev.unit_cost) * curr.bottle_qty)::numeric, 2) AS extra_cost_on_latest
       FROM ranked curr
       INNER JOIN ranked prev
         ON prev.wine_id = curr.wine_id
        AND prev.rn = 2
       WHERE curr.rn = 1
         AND curr.unit_cost > prev.unit_cost
         AND (((curr.unit_cost - prev.unit_cost) / NULLIF(prev.unit_cost, 0)) * 100) >= $2
       ORDER BY diff_pct DESC, diff_amount DESC`,
      [workspaceId, minPct]
    );

    return res.rows.map((r) => {
      const diffPct = Number(r.diff_pct || 0);
      return {
        wine_id: r.wine_id,
        wine_name: r.wine_name,
        vintage: r.vintage,
        latest_invoice_id: r.latest_invoice_id,
        latest_invoice_number: r.latest_invoice_number,
        latest_invoice_date: r.latest_invoice_date,
        latest_supplier_name: r.latest_supplier_name,
        latest_bottle_qty: Number(r.latest_bottle_qty || 0),
        prev_invoice_id: r.prev_invoice_id,
        prev_invoice_number: r.prev_invoice_number,
        prev_invoice_date: r.prev_invoice_date,
        prev_supplier_name: r.prev_supplier_name,
        old_unit_cost: Number(r.old_unit_cost || 0),
        new_unit_cost: Number(r.new_unit_cost || 0),
        diff_amount: Number(r.diff_amount || 0),
        diff_pct: diffPct,
        extra_cost_on_latest: Number(r.extra_cost_on_latest || 0),
        supplier_changed: r.prev_supplier_name !== r.latest_supplier_name,
        severity: diffPct >= 10 ? 'HIGH_CREEP' : diffPct >= 5 ? 'MED_CREEP' : 'LOW_CREEP',
      };
    });
  } catch (err) {
    console.error('fetchPriceCreepAlerts error:', err);
    return [];
  }
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const workspaceId = searchParams.get('workspaceId');
    const lang = searchParams.get('lang') === 'en' ? 'en' : 'zh';
    const rawCreepPct = Number(searchParams.get('creepPct'));
    const minCreepPct = Number.isFinite(rawCreepPct) && rawCreepPct >= 0
      ? Math.min(rawCreepPct, 100)
      : 0.5;

    if (!workspaceId) {
      return NextResponse.json({ error: '缺少 workspaceId' }, { status: 400 });
    }

    await ensureSupplierMoqColumns();

    let restaurantName = '本餐廳';
    try {
      const wsRes = await queryNeon(
        `SELECT restaurant_name FROM somm_jr.restaurant_workspaces WHERE id = $1 LIMIT 1`,
        [workspaceId]
      );
      restaurantName = wsRes.rows[0]?.restaurant_name || (lang === 'en' ? 'our restaurant' : '本餐廳');
    } catch {
      restaurantName = lang === 'en' ? 'our restaurant' : '本餐廳';
    }

    const [alertsRes, dueInvoicesRes, priceCreepAlerts] = await Promise.all([
      queryNeon(
        `SELECT
           w.id AS wine_id,
           w.wine_name,
           w.vintage,
           w.supplier_id,
           w.cost_price,
           COALESCE(s.supplier_name, '未指定供應商') AS supplier_name,
           s.contact_whatsapp,
           s.default_moq,
           s.default_credit_terms,
           COALESCE(s.moq_type, 'bottles') AS moq_type,
           s.moq_value,
           w.moq,
           w.credit_terms,
           w.current_stock,
           w.reorder_threshold,
           w.suggested_order_qty,
           CASE
             WHEN w.current_stock <= 0 THEN 'OUT_OF_STOCK_RED'
             ELSE 'LOW_STOCK_RED'
           END AS severity
         FROM somm_jr.wines w
         LEFT JOIN somm_jr.suppliers s ON s.id = w.supplier_id
         WHERE w.workspace_id = $1
           AND w.is_active = TRUE
           AND (w.current_stock <= 0 OR w.current_stock <= COALESCE(w.reorder_threshold, 0))
         ORDER BY w.current_stock ASC, w.wine_name ASC`,
        [workspaceId]
      ),
      queryNeon(
        `SELECT
           i.id,
           i.invoice_number,
           COALESCE(s.supplier_name, '未指定供應商') AS supplier_name,
           i.invoice_date,
           i.due_date,
           (i.due_date - CURRENT_DATE)::int AS days_until_due
         FROM somm_jr.purchase_invoices i
         LEFT JOIN somm_jr.suppliers s ON s.id = i.supplier_id
         WHERE i.workspace_id = $1
           AND i.due_date IS NOT NULL
           AND i.due_date <= CURRENT_DATE + INTERVAL '7 days'
         ORDER BY i.due_date ASC`,
        [workspaceId]
      ),
      fetchPriceCreepAlerts(workspaceId, minCreepPct),
    ]);

    const priceCreepTotalExtra = Math.round(
      priceCreepAlerts.reduce((sum, item) => sum + Number(item.extra_cost_on_latest || 0), 0) * 100
    ) / 100;

    const groupedMap = new Map();
    for (const row of alertsRes.rows) {
      const key = row.supplier_name;
      if (!groupedMap.has(key)) {
        const moqType = row.moq_type === 'amount' ? 'amount' : 'bottles';
        const fallbackMoq = Number(row.default_moq || row.moq || 6);
        const moqValue = row.moq_value !== null && row.moq_value !== undefined
          ? Number(row.moq_value)
          : fallbackMoq;

        groupedMap.set(key, {
          supplier_id: row.supplier_id || null,
          supplier_name: row.supplier_name,
          contact_whatsapp: row.contact_whatsapp || null,
          credit_terms: row.default_credit_terms || row.credit_terms || '30 Days',
          moq_type: moqType,
          moq_value: moqValue,
          moq: moqValue,
          items: [],
          total_suggested_qty: 0,
          estimated_total_amount: 0,
          missing_cost_count: 0,
          meets_moq: false,
        });
      }
      const group = groupedMap.get(key);
      const baseQty = group.moq_type === 'bottles'
        ? Math.max(Number(row.suggested_order_qty || row.moq || 6), Number(row.moq || 6))
        : Math.max(1, Number(row.suggested_order_qty || row.moq || 6));
      const unitCost = Number(row.cost_price || 0);
      if (unitCost <= 0) group.missing_cost_count += 1;

      group.items.push({ ...row, order_qty: baseQty, unit_cost: unitCost });
      group.total_suggested_qty += baseQty;
      group.estimated_total_amount += unitCost * baseQty;

      if (group.moq_type === 'amount') {
        group.meets_moq = group.estimated_total_amount >= group.moq_value;
      } else {
        group.meets_moq = group.total_suggested_qty >= group.moq_value;
      }
    }

    const supplierDrafts = Array.from(groupedMap.values()).map((group) => {
      const moqLabel = group.moq_type === 'amount'
        ? `HK$${Math.round(group.moq_value).toLocaleString()}`
        : `${Math.round(group.moq_value)} ${lang === 'en' ? 'btl' : '支'}`;

      const amountShort = Math.max(0, Math.round(group.moq_value - group.estimated_total_amount));
      const bottleShort = Math.max(0, Math.round(group.moq_value - group.total_suggested_qty));

      const statusNoteZh = group.meets_moq
        ? ''
        : group.moq_type === 'amount'
          ? `（未達 M.O.Q，尚差約 HK$${amountShort.toLocaleString()}${group.missing_cost_count > 0 ? '，部分酒款未填入貨價' : ''}）`
          : `（未達 M.O.Q，尚差 ${bottleShort} 支）`;

      const statusNoteEn = group.meets_moq
        ? ''
        : group.moq_type === 'amount'
          ? ` (Below MOQ, short ~HK$${amountShort.toLocaleString()}${group.missing_cost_count > 0 ? ', some items missing cost' : ''})`
          : ` (Below MOQ, short ${bottleShort} btl)`;

      const lines = group.items.map((it) => {
        const stockNum = Number(it.current_stock || 0);
        const stockLabel = Number.isInteger(stockNum) ? stockNum : stockNum.toFixed(1);
        return `- ${it.wine_name} (${it.vintage || 'NV'}) x ${it.order_qty} btl [Stock: ${stockLabel}]`;
      });

      const totalAmountText = group.estimated_total_amount > 0
        ? ` (~HK$${Math.round(group.estimated_total_amount).toLocaleString()})`
        : '';

      const draft =
        lang === 'en'
          ? [
              `Hi ${group.supplier_name},`,
              `Restock order from ${restaurantName} (${group.credit_terms}, MOQ ${moqLabel}):`,
              ...lines,
              `Total: ${group.total_suggested_qty} btl${totalAmountText}${statusNoteEn}`,
              `Please confirm availability and delivery schedule. Thanks!`,
            ].join('\n')
          : [
              `你好 ${group.supplier_name}，`,
              `我哋係 ${restaurantName}，以下為補貨落貨單（數期：${group.credit_terms}，M.O.Q：${moqLabel}）：`,
              ...lines,
              `合計：${group.total_suggested_qty} 支${totalAmountText}${statusNoteZh}`,
              `麻煩確認存貨同送貨時間，唔該晒！`,
            ].join('\n');

      return {
        ...group,
        moq_label: moqLabel,
        whatsapp_draft: draft,
        whatsapp_url: buildWhatsAppUrl(group.contact_whatsapp, draft),
      };
    });

    const creepSummaryZh = priceCreepAlerts.length > 0
      ? `，${priceCreepAlerts.length} 款酒最近入貨加價。`
      : '。';
    const creepSummaryEn = priceCreepAlerts.length > 0
      ? `, ${priceCreepAlerts.length} wine(s) had price increases.`
      : '.';

    return NextResponse.json({
      redAlertCount: alertsRes.rows.length,
      redAlerts: alertsRes.rows,
      supplierDrafts,
      dueInvoices: dueInvoicesRes.rows,
      priceCreepThresholdPct: minCreepPct,
      priceCreepCount: priceCreepAlerts.length,
      priceCreepTotalExtra,
      priceCreepAlerts,
      pushSummary:
        lang === 'en'
          ? `${alertsRes.rows.length} wines below red line, ${dueInvoicesRes.rows.length} invoices due within 7 days${creepSummaryEn}`
          : `${alertsRes.rows.length} 款酒低於紅線，${dueInvoicesRes.rows.length} 張發票 7 日內到期${creepSummaryZh}`,
    });
  } catch (err) {
    console.error('GET /api/somm-jr/alerts error:', err);
    return NextResponse.json({ error: '讀取紅線警示失敗' }, { status: 500 });
  }
}
