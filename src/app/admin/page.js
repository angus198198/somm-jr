'use client';

import { Fragment, useMemo, useState } from 'react';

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

function fmtMoney(val) {
  if (val === null || val === undefined || val === '') return '-';
  const num = Number(val);
  if (Number.isNaN(num)) return String(val);
  return `$${num.toLocaleString('en-HK', { maximumFractionDigits: 2 })}`;
}

function getUserName(u) {
  return u?.full_name || u?.name || u?.display_name || u?.username || '(未填姓名)';
}

function getUserPhone(u) {
  return u?.phone || u?.phone_number || u?.mobile || '-';
}

function getWineName(w) {
  return w?.wine_name || w?.name || w?.title || '(未命名酒款)';
}

function getWineVintage(w) {
  return w?.vintage || 'NV';
}

function getWineCost(w) {
  return w?.cost_price ?? w?.unit_cost ?? w?.purchase_price ?? null;
}

function getWineSell(w) {
  return w?.sell_price ?? w?.selling_price ?? w?.menu_price ?? w?.bottle_price ?? null;
}

function getWineStock(w) {
  return w?.current_stock ?? w?.stock_qty ?? w?.stock_bottles ?? w?.qty ?? '-';
}

function getWinePar(w) {
  return w?.par_level ?? w?.min_stock ?? w?.reorder_level ?? w?.safety_stock ?? '-';
}

export default function SommJrAdminPage() {
  const [passcode, setPasscode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('__report__');
  const [expandedWsId, setExpandedWsId] = useState(null);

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
        setExpandedWsId(null);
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
    const suppliers = Array.isArray(tables.suppliers) ? tables.suppliers : [];

    const supplierMap = {};
    for (const s of suppliers) {
      if (s?.id !== undefined) {
        supplierMap[String(s.id)] = s?.name || s?.supplier_name || s?.company_name || '-';
      }
    }

    const winesByWs = {};
    for (const row of wines) {
      const wsId = row?.workspace_id;
      if (!wsId) continue;
      if (!winesByWs[wsId]) winesByWs[wsId] = [];
      winesByWs[wsId].push({
        ...row,
        _supplierLabel:
          row?.supplier_name ||
          (row?.supplier_id !== undefined && row?.supplier_id !== null
            ? supplierMap[String(row.supplier_id)] || '-'
            : '-'),
      });
    }

    const countByWs = (arr) => {
      const map = {};
      for (const row of arr) {
        const wsId = row?.workspace_id;
        if (!wsId) continue;
        map[wsId] = (map[wsId] || 0) + 1;
      }
      return map;
    };

    const invoiceCount = countByWs(invoices);
    const moveCount = countByWs(movements);

    const byUser = users.map((u) => {
      const list = workspaces
        .filter((w) => String(w.owner_user_id) === String(u.id))
        .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
        .map((w) => {
          const wsWines = winesByWs[w.id] || [];
          return {
            ...w,
            wineList: wsWines,
            wines: wsWines.length,
            invoices: invoiceCount[w.id] || 0,
            movements: moveCount[w.id] || 0,
            isActive: w.status !== 'soft_deleted' && !w.deleted_at,
          };
        });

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

  function toggleWinePanel(wsId) {
    setExpandedWsId((prev) => (prev === wsId ? null : wsId));
  }

  return (
    <main className="min-h-screen bg-[#070D1E] text-slate-100 p-4 md:p-6">
      <div className="max-w-6xl mx-auto space-y-5">
        <div className="flex items-center justify-between border-b border-[#253C73] pb-3">
          <div>
            <h1 className="text-lg font-bold text-[#F0D283]">Somm Jr. HQ Console</h1>
            <p className="text-xs text-slate-400">Somm 用家與餐廳歷程簡明報告（可撳酒款數字展開明細）</p>
          </div>
          {data && (
            <button
              type="button"
              onClick={() => {
                setData(null);
                setPasscode('');
                setTab('__report__');
                setExpandedWsId(null);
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
                                <th className="py-1.5 pr-3 font-medium text-right">酒款（點擊查看）</th>
                                <th className="py-1.5 pr-3 font-medium text-right">發票</th>
                                <th className="py-1.5 font-medium text-right">異動</th>
                              </tr>
                            </thead>
                            <tbody>
                              {u.workspaces.map((w) => {
                                const isExpanded = expandedWsId === w.id;
                                return (
                                  <Fragment key={w.id}>
                                    <tr className="border-b border-[#162749] last:border-b-0">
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
                                      <td className="py-2 pr-3 text-right">
                                        <button
                                          type="button"
                                          onClick={() => toggleWinePanel(w.id)}
                                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-semibold border transition ${
                                            isExpanded
                                              ? 'bg-[#D4AF37] text-[#070D1E] border-[#D4AF37]'
                                              : 'bg-[#132346] text-[#F0D283] border-[#D4AF37]/40 hover:border-[#D4AF37]'
                                          }`}
                                        >
                                          <span>{w.wines}</span>
                                          <span className="text-[10px]">{isExpanded ? '▲' : '▼'}</span>
                                        </button>
                                      </td>
                                      <td className="py-2 pr-3 text-right text-slate-200">{w.invoices}</td>
                                      <td className="py-2 text-right text-slate-200">{w.movements}</td>
                                    </tr>

                                    {isExpanded && (
                                      <tr className="border-b border-[#162749] bg-[#070D1E]/75">
                                        <td colSpan={7} className="p-3">
                                          <div className="rounded-xl bg-[#0A1429] border border-[#253C73] p-3 space-y-2">
                                            <div className="flex items-center justify-between">
                                              <p className="text-xs font-bold text-[#F0D283]">
                                                {w.restaurant_name} — 酒款明細 Report（{w.wines} 款）
                                              </p>
                                              <button
                                                type="button"
                                                onClick={() => setExpandedWsId(null)}
                                                className="text-[11px] text-slate-400 hover:text-slate-200"
                                              >
                                                收起
                                              </button>
                                            </div>

                                            {w.wineList.length === 0 ? (
                                              <p className="text-xs text-slate-400">呢間餐廳暫時未有酒款紀錄。</p>
                                            ) : (
                                              <div className="overflow-x-auto">
                                                <table className="w-full text-xs text-left border-collapse">
                                                  <thead>
                                                    <tr className="text-slate-400 border-b border-[#1E335F]">
                                                      <th className="py-1.5 pr-3 font-medium">酒款名稱</th>
                                                      <th className="py-1.5 pr-3 font-medium">年份</th>
                                                      <th className="py-1.5 pr-3 font-medium">供應商</th>
                                                      <th className="py-1.5 pr-3 font-medium text-right">入貨價</th>
                                                      <th className="py-1.5 pr-3 font-medium text-right">售價</th>
                                                      <th className="py-1.5 pr-3 font-medium text-right">現有庫存</th>
                                                      <th className="py-1.5 font-medium text-right">安全紅線</th>
                                                    </tr>
                                                  </thead>
                                                  <tbody>
                                                    {w.wineList.map((wine) => (
                                                      <tr
                                                        key={wine.id || `${getWineName(wine)}-${getWineVintage(wine)}`}
                                                        className="border-b border-[#162749] last:border-b-0"
                                                      >
                                                        <td className="py-1.5 pr-3 font-semibold text-slate-100">
                                                          {getWineName(wine)}
                                                        </td>
                                                        <td className="py-1.5 pr-3 text-slate-300">
                                                          {getWineVintage(wine)}
                                                        </td>
                                                        <td className="py-1.5 pr-3 text-slate-300">
                                                          {wine._supplierLabel}
                                                        </td>
                                                        <td className="py-1.5 pr-3 text-right text-slate-200">
                                                          {fmtMoney(getWineCost(wine))}
                                                        </td>
                                                        <td className="py-1.5 pr-3 text-right text-slate-200">
                                                          {fmtMoney(getWineSell(wine))}
                                                        </td>
                                                        <td className="py-1.5 pr-3 text-right font-semibold text-[#F0D283]">
                                                          {getWineStock(wine)}
                                                        </td>
                                                        <td className="py-1.5 text-right text-slate-400">
                                                          {getWinePar(wine)}
                                                        </td>
                                                      </tr>
                                                    ))}
                                                  </tbody>
                                                </table>
                                              </div>
                                            )}
                                          </div>
                                        </td>
                                      </tr>
                                    )}
                                  </Fragment>
                                );
                              })}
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