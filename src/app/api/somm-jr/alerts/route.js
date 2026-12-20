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

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const workspaceId = searchParams.get('workspaceId');
    const lang = searchParams.get('lang') === 'en' ? 'en' : 'zh';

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

    const [alertsRes, dueInvoicesRes] = await Promise.all([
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
    ]);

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

    return NextResponse.json({
      redAlertCount: alertsRes.rows.length,
      redAlerts: alertsRes.rows,
      supplierDrafts,
      dueInvoices: dueInvoicesRes.rows,
      pushSummary:
        lang === 'en'
          ? `${alertsRes.rows.length} wines below red line, ${dueInvoicesRes.rows.length} invoices due within 7 days.`
          : `${alertsRes.rows.length} 款酒低於紅線，${dueInvoicesRes.rows.length} 張發票 7 日內到期。`,
    });
  } catch (err) {
    console.error('GET /api/somm-jr/alerts error:', err);
    return NextResponse.json({ error: '讀取紅線警示失敗' }, { status: 500 });
  }
}