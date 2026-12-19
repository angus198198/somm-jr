import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { queryNeon } from '@/lib/neon';

function normalizePhone(rawPhone) {
  return String(rawPhone || '').replace(/[\s\-()]/g, '').trim();
}

async function getWorkspacesByUserId(userId) {
  const wsRes = await queryNeon(
    `SELECT id, owner_user_id, restaurant_name, district, cuisine_type, status, deleted_at, created_at
     FROM somm_jr.restaurant_workspaces
     WHERE owner_user_id = $1 AND status = 'active'
     ORDER BY created_at DESC`,
    [userId]
  );
  return wsRes.rows || [];
}

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.provider || !session?.user?.providerAccountId) {
      return NextResponse.json({ authenticated: false, user: null, workspaces: [] });
    }

    const { provider, providerAccountId, email, name } = session.user;
    const userRes = await queryNeon(
      `SELECT id, full_name, phone, role_title, email, auth_provider, created_at
       FROM somm_jr.somm_users
       WHERE auth_provider = $1 AND provider_account_id = $2
       LIMIT 1`,
      [provider, providerAccountId]
    );

    if (userRes.rows.length === 0) {
      return NextResponse.json({
        authenticated: true,
        needsOnboarding: true,
        authUser: {
          provider,
          email: email || '',
          name: name || '',
        },
        user: null,
        workspaces: [],
      });
    }

    const user = userRes.rows[0];
    const workspaces = await getWorkspacesByUserId(user.id);

    return NextResponse.json({
      authenticated: true,
      needsOnboarding: workspaces.length === 0,
      authUser: {
        provider,
        email: email || user.email || '',
        name: name || user.full_name || '',
      },
      user,
      activeWorkspace: workspaces[0] || null,
      workspaces,
    });
  } catch (err) {
    return NextResponse.json({ error: err.message || '讀取登入資料失敗' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const session = await auth();
    if (!session?.user?.provider || !session?.user?.providerAccountId) {
      return NextResponse.json({ error: '請先登入帳號' }, { status: 401 });
    }

    const body = await request.json();
    const action = String(body?.action || 'onboard').trim();
    const { provider, providerAccountId, email } = session.user;

    // 動作 1：首次登入填寫「稱呼、電話、餐廳名稱」
    if (action === 'onboard') {
      const fullName = String(body?.fullName || '').trim();
      const phone = normalizePhone(body?.phone);
      const restaurantName = String(body?.restaurantName || '').trim();

      if (!fullName || !phone || !restaurantName) {
        return NextResponse.json(
          { error: '請填寫稱呼、電話及餐廳名稱' },
          { status: 400 }
        );
      }

      // 先檢查是否已有該 OAuth 帳號
      let userRes = await queryNeon(
        `SELECT id, full_name, phone, role_title, email, auth_provider
         FROM somm_jr.somm_users
         WHERE auth_provider = $1 AND provider_account_id = $2
         LIMIT 1`,
        [provider, providerAccountId]
      );

      let user = userRes.rows[0] || null;

      if (!user) {
        // 如果舊用戶以前用同一個電話建立過帳戶但未綁定 OAuth，直接無縫綁定保留舊資料
        const legacyRes = await queryNeon(
          `SELECT id, full_name, phone, role_title, email, auth_provider
           FROM somm_jr.somm_users
           WHERE phone = $1
           LIMIT 1`,
          [phone]
        );

        if (legacyRes.rows.length > 0 && !legacyRes.rows[0].auth_provider) {
          const bindRes = await queryNeon(
            `UPDATE somm_jr.somm_users
             SET full_name = $1,
                 auth_provider = $2,
                 provider_account_id = $3,
                 email = COALESCE(NULLIF($4, ''), email)
             WHERE id = $5
             RETURNING id, full_name, phone, role_title, email, auth_provider`,
            [fullName, provider, providerAccountId, email || '', legacyRes.rows[0].id]
          );
          user = bindRes.rows[0];
        } else {
          const insertRes = await queryNeon(
            `INSERT INTO somm_jr.somm_users (full_name, phone, email, auth_provider, provider_account_id)
             VALUES ($1, $2, NULLIF($3, ''), $4, $5)
             RETURNING id, full_name, phone, role_title, email, auth_provider`,
            [fullName, phone, email || '', provider, providerAccountId]
          );
          user = insertRes.rows[0];
        }
      }

      // 檢查是否已有同名餐廳，沒有則新增
      const existingWs = await queryNeon(
        `SELECT id, owner_user_id, restaurant_name, status
         FROM somm_jr.restaurant_workspaces
         WHERE owner_user_id = $1 AND LOWER(restaurant_name) = LOWER($2) AND status = 'active'
         LIMIT 1`,
        [user.id, restaurantName]
      );

      let activeWorkspace = existingWs.rows[0] || null;
      if (!activeWorkspace) {
        const wsInsert = await queryNeon(
          `INSERT INTO somm_jr.restaurant_workspaces (owner_user_id, restaurant_name, status)
           VALUES ($1, $2, 'active')
           RETURNING id, owner_user_id, restaurant_name, status`,
          [user.id, restaurantName]
        );
        activeWorkspace = wsInsert.rows[0];
      }

      const workspaces = await getWorkspacesByUserId(user.id);
      return NextResponse.json({ user, activeWorkspace, workspaces });
    }

    // 動作 2：「轉工」— 直接新增一間新餐廳（免重填稱呼同電話）
    if (action === 'create_workspace') {
      const restaurantName = String(body?.restaurantName || '').trim();
      if (!restaurantName) {
        return NextResponse.json({ error: '請輸入新餐廳名稱' }, { status: 400 });
      }

      const userRes = await queryNeon(
        `SELECT id, full_name, phone, role_title, email, auth_provider
         FROM somm_jr.somm_users
         WHERE auth_provider = $1 AND provider_account_id = $2
         LIMIT 1`,
        [provider, providerAccountId]
      );

      if (userRes.rows.length === 0) {
        return NextResponse.json({ error: '請先完成基本資料登記' }, { status: 400 });
      }

      const user = userRes.rows[0];
      const existingWs = await queryNeon(
        `SELECT id, owner_user_id, restaurant_name, status
         FROM somm_jr.restaurant_workspaces
         WHERE owner_user_id = $1 AND LOWER(restaurant_name) = LOWER($2) AND status = 'active'
         LIMIT 1`,
        [user.id, restaurantName]
      );

      let activeWorkspace = existingWs.rows[0] || null;
      if (!activeWorkspace) {
        const wsInsert = await queryNeon(
          `INSERT INTO somm_jr.restaurant_workspaces (owner_user_id, restaurant_name, status)
           VALUES ($1, $2, 'active')
           RETURNING id, owner_user_id, restaurant_name, status`,
          [user.id, restaurantName]
        );
        activeWorkspace = wsInsert.rows[0];
      }

      const workspaces = await getWorkspacesByUserId(user.id);
      return NextResponse.json({ user, activeWorkspace, workspaces });
    }

    return NextResponse.json({ error: '不支援的操作' }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ error: err.message || '處理登入資料失敗' }, { status: 500 });
  }
}