import { NextResponse } from 'next/server';
import { queryNeon } from '@/lib/neon';

function normalizePhone(rawPhone) {
  return String(rawPhone || '').replace(/[\s\-()]/g, '').trim();
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const phone = normalizePhone(searchParams.get('phone'));
    const userId = searchParams.get('userId');

    if (!phone && !userId) {
      return NextResponse.json(
        { error: '請提供 phone 或 userId' },
        { status: 400 }
      );
    }

    const userRes = phone
      ? await queryNeon(
          `SELECT id, full_name, phone, role_title, preferred_order_channel, created_at
           FROM somm_jr.somm_users
           WHERE phone = $1`,
          [phone]
        )
      : await queryNeon(
          `SELECT id, full_name, phone, role_title, preferred_order_channel, created_at
           FROM somm_jr.somm_users
           WHERE id = $1`,
          [userId]
        );

    if (userRes.rows.length === 0) {
      return NextResponse.json({ user: null, activeWorkspace: null, workspaces: [] });
    }

    const user = userRes.rows[0];
    const wsRes = await queryNeon(
      `SELECT id, owner_user_id, restaurant_name, district, cuisine_type, status, deleted_at, created_at
       FROM somm_jr.restaurant_workspaces
       WHERE owner_user_id = $1
       ORDER BY created_at DESC`,
      [user.id]
    );

    const activeWorkspaces = wsRes.rows.filter((w) => w.status === 'active');

    return NextResponse.json({
      user,
      activeWorkspace: activeWorkspaces[0] || null,
      workspaces: activeWorkspaces,
      archivedCount: wsRes.rows.filter((w) => w.status === 'soft_deleted').length,
    });
  } catch (err) {
    console.error('GET /api/somm-jr/workspace error:', err);
    return NextResponse.json({ error: '查詢工作區失敗' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const action = body?.action;

    if (action === 'register') {
      const fullName = String(body.full_name || '').trim();
      const phone = normalizePhone(body.phone);
      const roleTitle = String(body.role_title || 'Sommelier').trim();
      const restaurantName = String(body.restaurant_name || '').trim();
      const district = body.district ? String(body.district).trim() : null;
      const cuisineType = body.cuisine_type ? String(body.cuisine_type).trim() : null;

      if (!fullName || !phone || !restaurantName) {
        return NextResponse.json(
          { error: '姓名、電話號碼及現時負責餐廳名稱為必填' },
          { status: 400 }
        );
      }

      const userRes = await queryNeon(
        `INSERT INTO somm_jr.somm_users (full_name, phone, role_title)
         VALUES ($1, $2, $3)
         ON CONFLICT (phone) DO UPDATE SET
           full_name = EXCLUDED.full_name,
           role_title = EXCLUDED.role_title,
           updated_at = NOW()
         RETURNING id, full_name, phone, role_title`,
        [fullName, phone, roleTitle]
      );
      const user = userRes.rows[0];

      const existingActive = await queryNeon(
        `SELECT id, restaurant_name, district, cuisine_type, status
         FROM somm_jr.restaurant_workspaces
         WHERE owner_user_id = $1 AND status = 'active'
         ORDER BY created_at DESC LIMIT 1`,
        [user.id]
      );

      let workspace = existingActive.rows[0];
      if (!workspace) {
        const wsRes = await queryNeon(
          `INSERT INTO somm_jr.restaurant_workspaces
             (owner_user_id, restaurant_name, district, cuisine_type, status)
           VALUES ($1, $2, $3, $4, 'active')
           RETURNING id, restaurant_name, district, cuisine_type, status`,
          [user.id, restaurantName, district, cuisineType]
        );
        workspace = wsRes.rows[0];
      }

      return NextResponse.json({ user, activeWorkspace: workspace }, { status: 201 });
    }

    if (action === 'leave') {
      const { userId, workspaceId } = body;
      if (!userId || !workspaceId) {
        return NextResponse.json({ error: '缺少 userId 或 workspaceId' }, { status: 400 });
      }

      const res = await queryNeon(
        `UPDATE somm_jr.restaurant_workspaces
         SET status = 'soft_deleted', deleted_at = NOW()
         WHERE id = $1 AND owner_user_id = $2
         RETURNING id, restaurant_name, status, deleted_at`,
        [workspaceId, userId]
      );

      if (res.rows.length === 0) {
        return NextResponse.json({ error: '找不到對應餐廳工作區' }, { status: 404 });
      }

      return NextResponse.json({ removedWorkspace: res.rows[0] });
    }

    if (action === 'create_workspace') {
      const userId = body.userId;
      const restaurantName = String(body.restaurant_name || '').trim();
      const district = body.district ? String(body.district).trim() : null;
      const cuisineType = body.cuisine_type ? String(body.cuisine_type).trim() : null;

      if (!userId || !restaurantName) {
        return NextResponse.json(
          { error: '缺少 userId 或新餐廳名稱' },
          { status: 400 }
        );
      }

      const res = await queryNeon(
        `INSERT INTO somm_jr.restaurant_workspaces
           (owner_user_id, restaurant_name, district, cuisine_type, status)
         VALUES ($1, $2, $3, $4, 'active')
         RETURNING id, restaurant_name, district, cuisine_type, status`,
        [userId, restaurantName, district, cuisineType]
      );

      return NextResponse.json({ activeWorkspace: res.rows[0] }, { status: 201 });
    }

    return NextResponse.json({ error: '不支援的 action' }, { status: 400 });
  } catch (err) {
    console.error('POST /api/somm-jr/workspace error:', err);
    return NextResponse.json({ error: '工作區操作失敗' }, { status: 500 });
  }
}