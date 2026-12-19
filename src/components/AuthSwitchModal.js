'use client';

import { useEffect, useState } from 'react';

export default function AuthSwitchModal({
  open,
  onClose,
  currentWorkspace,
  onWorkspaceSelected,
}) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [providers, setProviders] = useState({ google: true, facebook: false, apple: false });
  const [authState, setAuthState] = useState({
    authenticated: false,
    needsOnboarding: false,
    authUser: null,
    user: null,
    workspaces: [],
  });

  // 首次登記 3 欄
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [restaurantName, setRestaurantName] = useState('');

  // 轉工新餐廳名
  const [newJobRestaurant, setNewJobRestaurant] = useState('');

  // 一鍵加入主畫面 (PWA)
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isIos, setIsIos] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [showIosTip, setShowIosTip] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const ua = window.navigator.userAgent.toLowerCase();
    setIsIos(/iphone|ipad|ipod/.test(ua));
    setIsStandalone(
      window.matchMedia?.('(display-mode: standalone)').matches ||
        window.navigator.standalone === true
    );

    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setErrorMsg('');

    async function loadAuthInfo() {
      setLoading(true);
      try {
        const [provRes, profRes] = await Promise.all([
          fetch('/api/somm-jr/auth-providers'),
          fetch('/api/somm-jr/auth-profile'),
        ]);
        const provData = await provRes.json().catch(() => ({}));
        const profData = await profRes.json().catch(() => ({}));
        if (cancelled) return;

        setProviders({
          google: Boolean(provData.google),
          facebook: Boolean(provData.facebook),
          apple: Boolean(provData.apple),
        });
        setAuthState({
          authenticated: Boolean(profData.authenticated),
          needsOnboarding: Boolean(profData.needsOnboarding),
          authUser: profData.authUser || null,
          user: profData.user || null,
          workspaces: Array.isArray(profData.workspaces) ? profData.workspaces : [],
        });

        if (profData.authUser?.name && !fullName) {
          setFullName(profData.authUser.name);
        }
        if (profData.user?.full_name) {
          setFullName(profData.user.full_name);
        }
        if (profData.user?.phone) {
          setPhone(profData.user.phone);
        }
      } catch (err) {
        if (!cancelled) setErrorMsg(err.message || '讀取帳號狀態失敗');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadAuthInfo();
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  async function handleOAuthSignIn(providerId) {
    try {
      setLoading(true);
      setErrorMsg('');
      const csrfRes = await fetch('/api/auth/csrf');
      const csrfData = await csrfRes.json();
      if (!csrfData?.csrfToken) {
        throw new Error('無法取得登入驗證 token');
      }

      const form = document.createElement('form');
      form.method = 'POST';
      form.action = `/api/auth/signin/${providerId}`;

      const csrfInput = document.createElement('input');
      csrfInput.type = 'hidden';
      csrfInput.name = 'csrfToken';
      csrfInput.value = csrfData.csrfToken;
      form.appendChild(csrfInput);

      const cbInput = document.createElement('input');
      cbInput.type = 'hidden';
      cbInput.name = 'callbackUrl';
      cbInput.value = window.location.origin + '/';
      form.appendChild(cbInput);

      document.body.appendChild(form);
      form.submit();
    } catch (err) {
      setErrorMsg(err.message || '啟動登入失敗，請稍後再試');
      setLoading(false);
    }
  }

  async function handleOnboardSubmit(e) {
    e.preventDefault();
    setErrorMsg('');
    if (!fullName.trim() || !phone.trim() || !restaurantName.trim()) {
      setErrorMsg('請填寫稱呼、電話及餐廳名稱');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/somm-jr/auth-profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'onboard',
          fullName: fullName.trim(),
          phone: phone.trim(),
          restaurantName: restaurantName.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || '登記失敗');
        return;
      }
      if (data.activeWorkspace && typeof onWorkspaceSelected === 'function') {
        await onWorkspaceSelected(data.activeWorkspace, data.user);
      }
      onClose();
    } catch (err) {
      setErrorMsg(err.message || '登記失敗');
    } finally {
      setLoading(false);
    }
  }

  async function handleSwitchExisting(ws) {
    setErrorMsg('');
    setLoading(true);
    try {
      if (typeof onWorkspaceSelected === 'function') {
        await onWorkspaceSelected(ws, authState.user);
      }
      onClose();
    } catch (err) {
      setErrorMsg(err.message || '切換餐廳失敗');
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateNewJob(e) {
    e.preventDefault();
    setErrorMsg('');
    if (!newJobRestaurant.trim()) {
      setErrorMsg('請輸入新餐廳名稱');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/somm-jr/auth-profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_workspace',
          restaurantName: newJobRestaurant.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || '新增餐廳失敗');
        return;
      }
      setNewJobRestaurant('');
      if (data.activeWorkspace && typeof onWorkspaceSelected === 'function') {
        await onWorkspaceSelected(data.activeWorkspace, data.user);
      }
      onClose();
    } catch (err) {
      setErrorMsg(err.message || '新增餐廳失敗');
    } finally {
      setLoading(false);
    }
  }

  async function handleAddToHomeScreen() {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      await deferredPrompt.userChoice.catch(() => {});
      setDeferredPrompt(null);
      return;
    }
    if (isIos) {
      setShowIosTip((prev) => !prev);
      return;
    }
    setShowIosTip((prev) => !prev);
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#0D1830] border border-[#D4AF37]/50 p-4 space-y-3 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#F0D283]">
              {!authState.authenticated
                ? '登入 Somm Jr.'
                : authState.needsOnboarding
                  ? '首次設定（只需填一次）'
                  : '轉工 / 切換餐廳'}
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              {!authState.authenticated
                ? '使用帳號安全登入，保存你的餐廳酒單與發票紀錄。'
                : authState.needsOnboarding
                  ? '填寫稱呼、電話與餐廳名稱即可開始使用。'
                  : `${authState.user?.full_name || ''}（${authState.user?.phone || ''}）`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-slate-400 hover:text-slate-200 px-2 py-1"
          >
            關閉
          </button>
        </div>

        {errorMsg && (
          <div className="rounded-xl bg-red-950/70 border border-red-500/40 px-3 py-2 text-xs text-red-200">
            {errorMsg}
          </div>
        )}

        {/* 1. 未登入：顯示已啟用的 OAuth 按鈕 */}
        {!authState.authenticated && (
          <div className="space-y-2">
            {providers.google && (
              <button
                type="button"
                disabled={loading}
                onClick={() => handleOAuthSignIn('google')}
                className="w-full py-2.5 px-3 rounded-xl text-sm font-bold bg-white text-slate-900 hover:bg-slate-100 transition"
              >
                使用 Google 帳號登入
              </button>
            )}
            {providers.facebook && (
              <button
                type="button"
                disabled={loading}
                onClick={() => handleOAuthSignIn('facebook')}
                className="w-full py-2.5 px-3 rounded-xl text-sm font-bold bg-[#1877F2] text-white hover:opacity-90 transition"
              >
                使用 Facebook 帳號登入
              </button>
            )}
            {providers.apple && (
              <button
                type="button"
                disabled={loading}
                onClick={() => handleOAuthSignIn('apple')}
                className="w-full py-2.5 px-3 rounded-xl text-sm font-bold bg-black text-white border border-slate-600 hover:bg-slate-900 transition"
              >
                使用 Apple ID 登入
              </button>
            )}
          </div>
        )}

        {/* 2. 已登入但未填資料：3 欄初始設定 */}
        {authState.authenticated && authState.needsOnboarding && (
          <form onSubmit={handleOnboardSubmit} className="space-y-2.5">
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="稱呼（例如：Angus）"
              className="w-full rounded-xl bg-[#070D1E] border border-[#253C73] px-3 py-2 text-sm text-slate-100"
            />
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="電話（例如：62282842）"
              className="w-full rounded-xl bg-[#070D1E] border border-[#253C73] px-3 py-2 text-sm text-slate-100"
            />
            <input
              type="text"
              value={restaurantName}
              onChange={(e) => setRestaurantName(e.target.value)}
              placeholder="餐廳名稱（例如：China Club）"
              className="w-full rounded-xl bg-[#070D1E] border border-[#253C73] px-3 py-2 text-sm text-slate-100"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl text-xs font-bold bg-[#D4AF37] text-[#070D1E]"
            >
              {loading ? '處理中...' : '完成設定並開始'}
            </button>
          </form>
        )}

        {/* 3. 已登入兼已完成登記：一鍵轉工 */}
        {authState.authenticated && !authState.needsOnboarding && (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-400">一鍵切換現有餐廳：</p>
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                {authState.workspaces.map((ws) => {
                  const isCurrent = String(ws.id) === String(currentWorkspace?.id);
                  return (
                    <button
                      key={ws.id}
                      type="button"
                      disabled={loading || isCurrent}
                      onClick={() => handleSwitchExisting(ws)}
                      className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold border transition flex items-center justify-between ${
                        isCurrent
                          ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#F0D283]'
                          : 'bg-[#070D1E] border-[#253C73] text-slate-100 hover:border-[#D4AF37]/60'
                      }`}
                    >
                      <span>{ws.restaurant_name}</span>
                      <span className="text-[10px]">
                        {isCurrent ? '使用中' : '切換 →'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <form onSubmit={handleCreateNewJob} className="space-y-2 pt-2 border-t border-[#1E3361]">
              <p className="text-[11px] font-semibold text-slate-400">
                轉工去新餐廳（唔使重打稱呼同電話）：
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newJobRestaurant}
                  onChange={(e) => setNewJobRestaurant(e.target.value)}
                  placeholder="輸入新餐廳名稱"
                  className="flex-1 rounded-xl bg-[#070D1E] border border-[#253C73] px-3 py-2 text-xs text-slate-100"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="px-3 py-2 rounded-xl text-xs font-bold bg-[#D4AF37] text-[#070D1E] shrink-0"
                >
                  轉工
                </button>
              </div>
            </form>

            <button
              type="button"
              onClick={() => {
                window.location.href = `/api/auth/signout?callbackUrl=${encodeURIComponent('/')}`;
              }}
              className="w-full py-2 rounded-xl text-xs text-red-300 border border-red-500/30 bg-red-950/30"
            >
              登出帳號
            </button>
          </div>
        )}

        {/* 4. 一鍵加入主畫面（iPhone / Android） */}
        {!isStandalone && (
          <div className="pt-2 border-t border-[#1E3361] space-y-2">
            <button
              type="button"
              onClick={handleAddToHomeScreen}
              className="w-full py-2 rounded-xl text-xs font-semibold bg-[#132346] border border-[#D4AF37]/40 text-[#F0D283]"
            >
              一鍵加入主畫面（iPhone / Android）
            </button>
            {showIosTip && (
              <div className="rounded-xl bg-[#070D1E] border border-[#253C73] p-2.5 text-[11px] text-slate-200 leading-relaxed">
                {isIos
                  ? 'iPhone Safari：撳底部「分享」圖示（向上箭咀）→ 揀「加入主畫面」→ 撳「加入」。'
                  : 'Android Chrome：撳右上角「⋮」選單 → 揀「加入主畫面」或「安裝應用程式」。'}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}