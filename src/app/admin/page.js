'use client';

import { useMemo, useState } from 'react';

function fmtDate(val) {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('zh-HK', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

function getUserName(u) {
  return u?.full_name || u?.name || u?.display_name || u?.username || '(未填姓名)';
}

function getUserPhone(u) {
  return u?.phone || u?.phone_number || u?.mobile || '-';
}

export default function SommJrAdminPage() {
  const [passcode, setPasscode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('__report__');

  async function handleLogin(e) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/somm-jr/admin', {
        headers: { 'x-admin-passcode': passcode.trim() },
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || '驗證失敗');
        setData(null);
      } else {
        setData(json);
        setTab('__report__');
      }
    } catch (err) {
      setError(err.message || '連線失敗');
    } finally {
      setLoading(false);
    }
  }

  const report = useMemo(() => {
    const tables = data?.tables || {};
    const users = Array.isArray(tables.somm_users) ? tables.somm_users : [];
    const workspaces = Array.isArray(tables.restaurant_workspaces) ? tables.restaurant_workspaces : [];
    const wines = Array.isArray(tables.wines) ? tables.wines : [];
    const invoices = Array.isArray(tables.purchase_invoices) ? tables.purchase_invoices : [];
    const movements = Array.isArray(tables.stock_movements) ? tables.stock_movements : [];

    const countByWs = (arr) => {
      const map = {};
      for (const row of arr) {
        const wsId = row?.workspace_id;
        if (!wsId) continue;
        map[wsId] = (map[wsId] || 0) + 1;
      }
      return map;
    };

    const wineCount = countByWs(wines);
    const invoiceCount = countByWs(invoices);
    const moveCount = countByWs(movements);

    const byUser = users.map((u) => {
      const list = workspaces
        .filter((w) => String(w.owner_user_id) === String(u.id))
        .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
        .map((w) => ({
          ...w,
          wines: wineCount[w.id] || 0,
          invoices: invoiceCount[w.id] || 0,
          movements: moveCount[w.id] || 0,
          isActive: w.status !== 'soft_deleted' && !w.deleted_at,
        }));

      const totalInvoices = list.reduce((s, w) => s + w.invoices, 0);
      const totalWines = list.reduce((s, w) => s + w.wines, 0);
      const activeRestaurants = list.filter((w) => w.isActive);

      return {
        id: u.id,
        name: getUserName(u),
        phone: getUserPhone(u),
        createdAt: u.created_at,
        workspaces: list,
        activeCount: activeRestaurants.length,
        totalRestaurants: list.length,
        totalWines,
        totalInvoices,
      };
    });

    return {
      byUser,
      totalUsers: users.length,
      totalWorkspaces: workspaces.length,
      totalActiveWorkspaces: workspaces.filter((w) => w.status !== 'soft_deleted' && !w.deleted_at).length,
      totalInvoices: invoices.length,
      totalWines: wines.length,
    };
  }, [data]);

  return (
    <main className="min-h-screen bg-[#070D1E] text-slate-100 p-4 md:p-6">
      <div className="max-w-6xl mx-auto space-y-5">
        <div className="flex items-center justify-between border-b border-[#253C73] pb-3">
          <div>
            <h1 className="text-lg font-bold text-[#F0D283]">Somm Jr. HQ Console</h1>
            <p className="text-xs text-slate-400">Somm 用家與餐廳歷程簡明報告</p>
          </div>
          {data && (
            <button
              type="button"
              onClick={() => {
                setData(null);
                setPasscode('');
                setTab('__report__');
              }}
              className="px-3 py-1.5 rounded-lg text-xs border border-[#253C73] text-slate-300"
            >
              登出
            </button>
          )}
        </div>

        {!data ? (
          <form onSubmit={handleLogin} className="max-w-sm rounded-2xl bg-[#0D1830] border border-[#253C73] p-5 space-y-3">
            <label className="block text-xs font-semibold text-[#F0D283]">Admin Passcode</label>
            <input
              type="password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="輸入管理密碼"
              className="w-full rounded-xl bg-[#070D1E] border border-[#253C73] px-3 py-2 text-sm focus:outline-none"
            />
            {error && <p className="text-xs text-red-400">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2 rounded-xl text-sm font-bold bg-[#D4AF37] text-[#070D1E]"
            >
              {loading ? '驗證中...' : '進入後台'}
            </button>
          </form>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl bg-[#0D1830] border border-[#253C73] p-3">
                <p className="text-[11px] text-slate-400">Somm 總數</p>
                <p className="text-xl font-bold text-[#F0D283]">{report.totalUsers}</p>
              </div>
              <div className="rounded-xl bg-[#0D1830] border border-[#253C73] p-3">
                <p className="text-[11px] text-slate-400">餐廳歷程（使用中 / 總數）</p>
                <p className="text-xl font-bold text-[#F0D283]">
                  {report.totalActiveWorkspaces} / {report.totalWorkspaces}
                </p>
              </div>
              <div className="rounded-xl bg-[#0D1830] border border-[#253C73] p-3">
                <p className="text-[11px] text-slate-400">累計酒款</p>
                <p className="text-xl font-bold text-[#F0D283]">{report.totalWines}</p>
              </div>
              <div className="rounded-xl bg-[#0D1830] border border-[#253C73] p-3">
                <p className="text-[11px] text-slate-400">累計發票</p>
                <p className="text-xl font-bold text-[#F0D283]">{report.totalInvoices}</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setTab('__report__')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                  tab === '__report__'
                    ? 'bg-[#D4AF37] text-[#070D1E] border-[#D4AF37]'
                    : 'bg-[#0D1830] text-slate-300 border-[#253C73]'
                }`}
              >
                簡明 Report
              </button>
              {(data.tableNames || []).map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => setTab(name)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                    tab === name
                      ? 'bg-[#D4AF37] text-[#070D1E] border-[#D4AF37]'
                      : 'bg-[#0D1830] text-slate-300 border-[#253C73]'
                  }`}
                >
                  {name} ({data.summary?.[name] ?? 0})
                </button>
              ))}
            </div>

            {tab === '__report__' ? (
              <div className="space-y-4">
                {report.byUser.length === 0 ? (
                  <div className="rounded-2xl bg-[#0D1830] border border-[#253C73] p-5 text-sm text-slate-400">
                    暫時未有 Somm 用家紀錄。
                  </div>
                ) : (
                  report.byUser.map((u) => (
                    <div
                      key={u.id}
                      className="rounded-2xl bg-[#0D1830] border border-[#253C73] p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E335F] pb-2.5">
                        <div>
                          <p className="text-base font-bold text-[#F0D283]">{u.name}</p>
                          <p className="text-xs text-slate-300">電話：{u.phone}</p>
                        </div>
                        <div className="text-right text-xs text-slate-400 space-y-0.5">
                          <p>
                            做過餐廳：<span className="text-slate-100 font-semibold">{u.totalRestaurants}</span> 間
                            （進行中 {u.activeCount}）
                          </p>
                          <p>
                            加入日期：{fmtDate(u.createdAt)} ｜ 酒款 {u.totalWines} ｜ 發票 {u.totalInvoices}
                          </p>
                        </div>
                      </div>

                      {u.workspaces.length === 0 ? (
                        <p className="text-xs text-slate-400">未有餐廳紀錄</p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs text-left border-collapse">
                            <thead>
                              <tr className="text-slate-400 border-b border-[#1E335F]">
                                <th className="py-1.5 pr-3 font-medium">餐廳名稱</th>
                                <th className="py-1.5 pr-3 font-medium">狀態</th>
                                <th className="py-1.5 pr-3 font-medium">建立日期</th>
                                <th className="py-1.5 pr-3 font-medium">離開日期</th>
                                <th className="py-1.5 pr-3 font-medium text-right">酒款</th>
                                <th className="py-1.5 pr-3 font-medium text-right">發票</th>
                                <th className="py-1.5 font-medium text-right">異動</th>
                              </tr>
                            </thead>
                            <tbody>
                              {u.workspaces.map((w) => (
                                <tr key={w.id} className="border-b border-[#162749] last:border-b-0">
                                  <td className="py-2 pr-3 font-semibold text-slate-100">{w.restaurant_name}</td>
                                  <td className="py-2 pr-3">
                                    <span
                                      className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                        w.isActive
                                          ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/40'
                                          : 'bg-slate-800 text-slate-300 border border-slate-600/50'
                                      }`}
                                    >
                                      {w.isActive ? '使用中' : '已離開'}
                                    </span>
                                  </td>
                                  <td className="py-2 pr-3 text-slate-300">{fmtDate(w.created_at)}</td>
                                  <td className="py-2 pr-3 text-slate-400">{fmtDate(w.deleted_at)}</td>
                                  <td className="py-2 pr-3 text-right text-slate-200">{w.wines}</td>
                                  <td className="py-2 pr-3 text-right text-slate-200">{w.invoices}</td>
                                  <td className="py-2 text-right text-slate-200">{w.movements}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="rounded-2xl bg-[#0D1830] border border-[#253C73] p-3 overflow-x-auto">
                <pre className="text-xs text-slate-200 whitespace-pre-wrap">
                  {JSON.stringify(data.tables?.[tab] || [], null, 2)}
                </pre>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}