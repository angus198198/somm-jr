import { NextResponse } from 'next/server';
import { queryNeon } from '@/lib/neon';

function buildWhatsAppUrl(phone, text) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return null;
  const normalized = digits.length === 8 ? `852${digits}` : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const workspaceId = searchParams.get('workspaceId');
    const lang = searchParams.get('lang') === 'en' ? 'en' : 'zh';

    if (!workspaceId) {
      return NextResponse.json({ error: '缺少 workspaceId' }, { status: 400 });
    }

    let restaurantName = 'Somm Jr.';
    try {
      const wsRes = await queryNeon(
        `SELECT name FROM somm_jr.workspaces WHERE id = $1 LIMIT 1`,
        [workspaceId]
      );
      restaurantName = wsRes.rows[0]?.name || 'Somm Jr.';
    } catch {
      restaurantName = 'Somm Jr.';
    }

    const [alertsRes, dueInvoicesRes] = await Promise.all([
      queryNeon(
        `SELECT
           w.id AS wine_id,
           w.wine_name,
           w.vintage,
           w.supplier_id,
           COALESCE(s.supplier_name, '未指定供應商') AS supplier_name,
           s.contact_whatsapp,
           w.moq,
           w.credit_terms,
           w.current_stock,
           w.reorder_threshold,
           w.suggested_order_qty,
           CASE
             WHEN w.current_stock = 0 THEN 'OUT_OF_STOCK_RED'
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
        groupedMap.set(key, {
          supplier_name: row.supplier_name,
          contact_whatsapp: row.contact_whatsapp || null,
          credit_terms: row.credit_terms || '30 Days',
          moq: Number(row.moq || 6),
          items: [],
          total_suggested_qty: 0,
          meets_moq: false,
        });
      }
      const group = groupedMap.get(key);
      const rowMoq = Number(row.moq || 6);
      const qty = Math.max(Number(row.suggested_order_qty || rowMoq), rowMoq);
      group.moq = Math.max(group.moq, rowMoq);
      group.items.push({ ...row, order_qty: qty });
      group.total_suggested_qty += qty;
      group.meets_moq = group.total_suggested_qty >= group.moq;
    }

    const supplierDrafts = Array.from(groupedMap.values()).map((group) => {
      const lines = group.items.map((it) => {
        const stockNum = Number(it.current_stock || 0);
        const stockLabel = Number.isInteger(stockNum) ? stockNum : stockNum.toFixed(1);
        return `- ${it.wine_name} (${it.vintage || 'NV'}) x ${it.order_qty} btl [Stock: ${stockLabel}]`;
      });

      const draft =
        lang === 'en'
          ? [
              `Hi ${group.supplier_name},`,
              `Restock order from ${restaurantName} (${group.credit_terms}, MOQ ${group.moq}):`,
              ...lines,
              `Total: ${group.total_suggested_qty} btl${group.meets_moq ? '' : ' (Below MOQ - please confirm)'}`,
              `Please confirm availability and delivery schedule. Thanks!`,
            ].join('\n')
          : [
              `你好 ${group.supplier_name}，`,
              `我哋係 ${restaurantName}，以下為補貨落貨單（數期：${group.credit_terms}，M.O.Q：${group.moq}）：`,
              ...lines,
              `合計：${group.total_suggested_qty} 支${group.meets_moq ? '' : '（未達 M.O.Q，請確認）'}`,
              `麻煩確認存貨同送貨時間，唔該晒！`,
            ].join('\n');

      return {
        ...group,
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