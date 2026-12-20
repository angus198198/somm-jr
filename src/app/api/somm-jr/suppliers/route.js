import { NextResponse } from 'next/server';
import { queryNeon } from '@/lib/neon';

async function ensureSupplierMoqColumns() {
  try {
    await queryNeon(
      `ALTER TABLE somm_jr.suppliers
         ADD COLUMN IF NOT EXISTS moq_type VARCHAR(16) DEFAULT 'bottles',
         ADD COLUMN IF NOT EXISTS moq_value NUMERIC(12,2) DEFAULT NULL`
    );
  } catch (e) {
    console.warn('ensureSupplierMoqColumns skipped:', e?.message);
  }
}

export async function GET(request) {
  try {
    await ensureSupplierMoqColumns();
    const { searchParams } = new URL(request.url);
    const workspaceId = searchParams.get('workspaceId');
    if (!workspaceId) {
      return NextResponse.json({ error: '缺少 workspaceId' }, { status: 400 });
    }
    const res = await queryNeon(
      `SELECT id, supplier_name, contact_whatsapp, default_moq, default_credit_terms,
              COALESCE(moq_type, 'bottles') AS moq_type,
              COALESCE(moq_value, default_moq, 6) AS moq_value
       FROM somm_jr.suppliers
       WHERE workspace_id = $1
       ORDER BY supplier_name ASC`,
      [workspaceId]
    );
    return NextResponse.json({ suppliers: res.rows });
  } catch (err) {
    console.error('GET /api/somm-jr/suppliers error:', err);
    return NextResponse.json({ error: '讀取供應商失敗' }, { status: 500 });
  }
}

export async function PATCH(request) {
  try {
    await ensureSupplierMoqColumns();
    const body = await request.json();
    const { id, workspaceId, supplier_name, contact_whatsapp, default_credit_terms, moq_type, moq_value } = body;

    if (!workspaceId || (!id && !supplier_name)) {
      return NextResponse.json({ error: '缺少必要欄位' }, { status: 400 });
    }

    const cleanType = moq_type === 'amount' ? 'amount' : 'bottles';
    const cleanVal = Math.max(0, Number(moq_value || 0)) || (cleanType === 'bottles' ? 6 : 0);
    const cleanWhatsapp = String(contact_whatsapp || '').trim() || null;
    const cleanTerms = String(default_credit_terms || '').trim() || '30 Days';
    const bottleDefault = cleanType === 'bottles' ? Math.max(1, Math.round(cleanVal)) : 6;

    let res;
    if (id) {
      res = await queryNeon(
        `UPDATE somm_jr.suppliers
         SET contact_whatsapp = $1,
             default_credit_terms = $2,
             moq_type = $3::varchar(16),
             moq_value = $4::numeric,
             default_moq = CASE WHEN $3::varchar(16) = 'bottles' THEN $5::integer ELSE default_moq END
         WHERE id = $6 AND workspace_id = $7
         RETURNING id, supplier_name, contact_whatsapp, default_credit_terms, default_moq, moq_type, moq_value`,
        [cleanWhatsapp, cleanTerms, cleanType, cleanVal, bottleDefault, id, workspaceId]
      );
    } else {
      res = await queryNeon(
        `INSERT INTO somm_jr.suppliers
           (workspace_id, supplier_name, contact_whatsapp, default_credit_terms, default_moq, moq_type, moq_value)
         VALUES ($1, $2, $3, $4, $5::integer, $6::varchar(16), $7::numeric)
         ON CONFLICT (workspace_id, supplier_name) DO UPDATE SET
           contact_whatsapp = EXCLUDED.contact_whatsapp,
           default_credit_terms = EXCLUDED.default_credit_terms,
           moq_type = EXCLUDED.moq_type,
           moq_value = EXCLUDED.moq_value,
           default_moq = CASE WHEN EXCLUDED.moq_type = 'bottles' THEN EXCLUDED.default_moq ELSE somm_jr.suppliers.default_moq END
         RETURNING id, supplier_name, contact_whatsapp, default_credit_terms, default_moq, moq_type, moq_value`,
        [workspaceId, supplier_name, cleanWhatsapp, cleanTerms, bottleDefault, cleanType, cleanVal]
      );
    }

    return NextResponse.json({ supplier: res.rows[0] || null });
  } catch (err) {
    console.error('PATCH /api/somm-jr/suppliers error:', err);
    return NextResponse.json({ error: err?.message || '更新供應商設定失敗' }, { status: 500 });
  }
}