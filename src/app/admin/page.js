'use client';

import { useState } from 'react';

export default function SommJrAdminPage() {
  const [passcode, setPasscode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('');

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
        setTab(json.tableNames?.[0] || '');
      }
    } catch (err) {
      setError(err.message || '連線失敗');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#070D1E] text-slate-100 p-4 md:p-6">
      <div className="max-w-6xl mx-auto space-y-5">
        <div className="flex items-center justify-between border-b border-[#253C73] pb-3">
          <div>
            <h1 className="text-lg font-bold text-[#F0D283]">Somm Jr. HQ Console</h1>
            <p className="text-xs text-slate-400">Neon somm_jr 內部總覽（自動偵測所有資料表）</p>
          </div>
          {data && (
            <button
              type="button"
              onClick={() => {
                setData(null);
                setPasscode('');
                setTab('');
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
              {(data.tableNames || []).map((name) => (
                <div key={name} className="rounded-xl bg-[#0D1830] border border-[#253C73] p-3">
                  <p className="text-[11px] text-slate-400 truncate">{name}</p>
                  <p className="text-xl font-bold text-[#F0D283]">{data.summary?.[name] ?? 0}</p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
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
                  {name}
                </button>
              ))}
            </div>

            <div className="rounded-2xl bg-[#0D1830] border border-[#253C73] p-3 overflow-x-auto">
              <pre className="text-xs text-slate-200 whitespace-pre-wrap">
                {JSON.stringify(data.tables?.[tab] || [], null, 2)}
              </pre>
            </div>
          </>
        )}
      </div>
    </main>
  );
}