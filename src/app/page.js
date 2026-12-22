'use client';
import AuthSwitchModal from '@/components/AuthSwitchModal';
import SommPitchCardModal from '@/components/SommPitchCardModal';

function getWineGpb(wine) {
  const n = Math.round(Number(wine?.glasses_per_bottle ?? 5));
  if (!Number.isFinite(n) || n < 1) return 5;
  return Math.min(20, n);
}

function stockToTotalGlasses(stock, gpb) {
  const safeGpb = Math.min(20, Math.max(1, Math.round(Number(gpb || 5) || 5)));
  return Math.max(0, Math.round(Number(stock || 0) * safeGpb));
}

function getOpenedRemainderGlasses(stock, gpb) {
  const safeGpb = Math.min(20, Math.max(1, Math.round(Number(gpb || 5) || 5)));
  return stockToTotalGlasses(stock, safeGpb) % safeGpb;
}

function formatBottleGlass(stock, gpb) {
  const safeGpb = Math.min(20, Math.max(1, Math.round(Number(gpb || 5) || 5)));
  const total = stockToTotalGlasses(stock, safeGpb);
  const full = Math.floor(total / safeGpb);
  const rem = total % safeGpb;
  if (rem === 0) return `${full} 支`;
  if (full === 0) return `${rem} 杯`;
  return `${full} 支 + ${rem} 杯`;
}

function getBtgStats(costPrice, btgPrice, gpb) {
  const safeGpb = Math.min(20, Math.max(1, Math.round(Number(gpb || 5) || 5)));
  const cost = Number(costPrice || 0);
  const btg = Number(btgPrice || 0);
  const costPerGlass = cost > 0 ? cost / safeGpb : 0;
  const profitPerGlass = btg > 0 && cost > 0 ? btg - costPerGlass : null;
  const gpPercent = btg > 0 && cost > 0 ? Math.round(((btg - costPerGlass) / btg) * 100) : null;
  return { costPerGlass, profitPerGlass, gpPercent, gpb: safeGpb };
}

import { useEffect, useState, useCallback } from 'react';
import { prepareInvoiceUpload } from '@/lib/compress-upload';
import GoldBottleLoader from '@/components/GoldBottleLoader';

const COPY = {
  zh: {
    subtitle: 'Somm 隨身落貨與計數助手',
    managing: '現正管理餐廳',
    switchBtn: '轉餐廳 / 重新設定 ⇄',
    profit: '本月利潤',
    stockValue: '庫存總值',
    redAlert: '紅線補貨',
    scanTitle: '發票上傳',
    scanDesc: '手機拍照或上載PDF',
    salesTitle: '記銷量 / 每日盤點',
    salesDesc: '逐支扣減或快速盤點反推',
    stockTitle: '酒單庫存與紅線',
    stockDesc: '款低於紅線 • 待補貨',
    reportTitle: '生成利潤報表',
    reportDesc: '一鍵看每支毛利與 GP%',
    supplierTitle: '供應商與落貨單',
    supplierDesc: 'M.O.Q、數期與 WhatsApp 草稿',
    excelTitle: '匯入 / 匯出 Excel 酒單',
    excelDesc: '酒名、入貨價、售價、供應商、M.O.Q、數期、紅線',
    importBtn: '匯入 CSV / Excel',
    exportBtn: '匯出 CSV 範本',
    bannerTitle: '庫存紅線警報',
    bannerCta: '查看補貨清單 →',
    navHome: '主頁',
    navInvoice: '發票',
    navStock: '酒單庫存',
    navProfit: '利潤報表',
    navSwitch: '轉工',
    modalTitle: '註冊 / 轉餐廳 / 重新設定',
    modalDesc: '輸入新餐廳名稱即可切換至新工作區。',
    phonePlaceholder: '電話（例如：91234567）',
    namePlaceholder: '姓名（例如：Angus）',
    newRestaurantPlaceholder: '餐廳名稱（例如：Central Bistro）',
    registerBtn: '登記 / 載入',
    leaveBtn: '軟刪除現有餐廳',
    createBtn: '轉新餐廳',
    closeBtn: '關閉',
    confirmInvoice: '確認發票入貨（+庫存）',
    saveSale: '記錄銷量',
    copyDraft: '複製 WhatsApp 草稿',
    noData: '暫無資料',
  },
  en: {
    subtitle: 'Somm Assistant for Ordering & Profit',
    managing: 'Active Workspace',
    switchBtn: 'Switch / Setup ⇄',
    profit: 'Monthly Profit',
    stockValue: 'Stock Value',
    redAlert: 'Red Alerts',
    scanTitle: 'Upload Invoice',
    scanDesc: 'Take a photo or upload PDF',
    salesTitle: 'Log Sales / Stocktake',
    salesDesc: 'Deduct bottles or quick count',
    stockTitle: 'Wine Stock & Alerts',
    stockDesc: 'items below threshold',
    reportTitle: 'Profit Report',
    reportDesc: 'Unit profit, total GP & GP%',
    supplierTitle: 'Suppliers & PO Drafts',
    supplierDesc: 'MOQ, credit terms & WhatsApp',
    excelTitle: 'Import / Export Excel',
    excelDesc: 'Wine, cost, price, supplier, MOQ, terms, alert',
    importBtn: 'Import CSV',
    exportBtn: 'Export CSV',
    bannerTitle: 'Red-Line Stock Alert',
    bannerCta: 'Restock List →',
    navHome: 'Home',
    navInvoice: 'Invoices',
    navStock: 'Inventory',
    navProfit: 'Profit',
    navSwitch: 'Switch',
    modalTitle: 'Register / Switch Restaurant',
    modalDesc: 'Enter a new restaurant name to switch workspaces.',
    phonePlaceholder: 'Phone (e.g. 91234567)',
    namePlaceholder: 'Name (e.g. Angus)',
    newRestaurantPlaceholder: 'Restaurant name (e.g. Central Bistro)',
    registerBtn: 'Register / Load',
    leaveBtn: 'Soft-Delete Current',
    createBtn: 'Switch to New',
    closeBtn: 'Close',
    confirmInvoice: 'Confirm Stock-In',
    saveSale: 'Record Sale',
    copyDraft: 'Copy WhatsApp Draft',
    noData: 'No records yet',
  },
};

function parseCsvRows(text) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.replace(/^"|"$/g, '').trim());
  return lines.slice(1).map((line) => {
    const cols = line.split(',').map((c) => c.replace(/^"|"$/g, '').trim());
    const obj = {};
    headers.forEach((h, i) => {
      obj[h] = cols[i] ?? '';
    });
    return obj;
  });
}

export default function SommJrPage() {
  const [lang, setLang] = useState('zh');
  const [user, setUser] = useState(null);
  const [workspace, setWorkspace] = useState(null);
  const [wines, setWines] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [report, setReport] = useState({ monthly: [], monthlyByWine: [], velocity30d: {}, deadStock: null,
    summary: { totalSoldBottles: 0, totalGrossProfit: 0, redAlertCount: 0 },
    items: [],
  });
  const [selectedProfitMonth, setSelectedProfitMonth] = useState('all');
  const [stocktakeMode, setStocktakeMode] = useState(false);
  const [deadStockDays, setDeadStockDays] = useState(30);
  const [deadStockScope, setDeadStockScope] = useState('allZero');
  const [showDeadStockDetail, setShowDeadStockDetail] = useState(true);
  const [togglingPromoWineId, setTogglingPromoWineId] = useState(null);
  const [stocktakeDrafts, setStocktakeDrafts] = useState({});
  const [editingWine, setEditingWine] = useState(null);
  const [showArchived, setShowArchived] = useState(false);
  const [showPitchModal, setShowPitchModal] = useState(false);
  const [showManualModal, setShowManualModal] = useState(false);
  const [archivedWines, setArchivedWines] = useState([]);
  const [suppliersList, setSuppliersList] = useState([]);
  const [stockSearch, setStockSearch] = useState('');
  const [stockCategory, setStockCategory] = useState('All');
  const [stockLowOnly, setStockLowOnly] = useState(false);
  const [receivingInvoiceId, setReceivingInvoiceId] = useState(null);
  const [uploadingReceiptInvoiceId, setUploadingReceiptInvoiceId] = useState(null);
  const [loadingArchived, setLoadingArchived] = useState(false);
  const activeReport = (() => {
    const allItems = Array.isArray(report?.items) ? report.items : [];
    const monthlyList = Array.isArray(report?.monthly) ? report.monthly : [];
    const validMonth =
      selectedProfitMonth !== 'all' && monthlyList.some((m) => m.month === selectedProfitMonth)
        ? selectedProfitMonth
        : 'all';

    if (validMonth === 'all' || !Array.isArray(report?.monthlyByWine)) {
      return {
        summary: report?.summary || { totalSoldBottles: 0, totalGrossProfit: 0, redAlertCount: 0, missingPriceSoldCount: 0 },
        items: allItems,
      };
    }

    const byWineMap = new Map();
    for (const r of report.monthlyByWine) {
      if (r.month === validMonth) {
        byWineMap.set(String(r.wine_id), r);
      }
    }

    const monthItems = allItems
      .map((it) => {
        const mRow = byWineMap.get(String(it.wine_id));
        const sold = mRow ? Number(mRow.sold_bottles || 0) : 0;
        const gp = mRow ? Number(mRow.total_gross_profit || 0) : 0;
        return {
          ...it,
          sold_bottles: sold,
          total_gross_profit: it.is_missing_price ? 0 : gp,
        };
      })
      .filter((it) => Number(it.sold_bottles || 0) > 0)
      .sort((a, b) => Number(b.total_gross_profit || 0) - Number(a.total_gross_profit || 0));

    const monthSummary = monthItems.reduce(
      (acc, row) => {
        const sold = Number(row.sold_bottles || 0);
        acc.totalSoldBottles += sold;
        if (!row.is_missing_price) {
          acc.totalGrossProfit += Number(row.total_gross_profit || 0);
        } else if (sold > 0) {
          acc.missingPriceSoldCount += 1;
        }
        if (row.is_red_alert) acc.redAlertCount += 1;
        return acc;
      },
      { totalSoldBottles: 0, totalGrossProfit: 0, redAlertCount: 0, missingPriceSoldCount: 0 }
    );

    return { summary: monthSummary, items: monthItems };
  })();
  const [alerts, setAlerts] = useState({
    redAlertCount: 0,
    redAlerts: [],
    supplierDrafts: [],
    dueInvoices: [],
  });

  const [activePanel, setActivePanel] = useState('home');
  const [showSwitchModal, setShowSwitchModal] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [editingPriceId, setEditingPriceId] = useState(null);
  const [editingPriceVal, setEditingPriceVal] = useState('');
  const [savingPrice, setSavingPrice] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busyCount, setBusyCount] = useState(0);
  const [busyMessage, setBusyMessage] = useState('處理中，請稍候…');
  const [invoicePage, setInvoicePage] = useState(1);
  const [stockPage, setStockPage] = useState(1);
  const beginBusy = useCallback((msg = '處理中，請稍候…') => {
    setBusyMessage(msg);
    setBusyCount((c) => c + 1);
  }, []);
  const endBusy = useCallback(() => {
    setBusyCount((c) => Math.max(0, c - 1));
  }, []);

  const [phoneInput, setPhoneInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [restaurantInput, setRestaurantInput] = useState('');

  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [previewReceiptUrl, setPreviewReceiptUrl] = useState('');
  const [thresholdDrafts, setThresholdDrafts] = useState({});
  const [savingWineId, setSavingWineId] = useState(null);
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [savingSupplier, setSavingSupplier] = useState(false);
  const [restockOverrides, setRestockOverrides] = useState({});
  const [extraDraftWines, setExtraDraftWines] = useState({});
  const [addWineSelection, setAddWineSelection] = useState({});

  function buildDynamicDraft(group, langMode) {
    const supName = group.supplier_name;
    const overrides = restockOverrides[supName] || {};
    const extras = extraDraftWines[supName] || [];
    const baseIds = new Set((group.items || []).map((it) => String(it.wine_id)));

    const mergedItems = [
      ...(group.items || []).map((it) => {
        const key = String(it.wine_id);
        const qty = overrides[key] !== undefined ? Math.max(0, Number(overrides[key])) : Number(it.order_qty || 0);
        return { ...it, order_qty: qty, unit_cost: Number(it.unit_cost ?? it.cost_price ?? 0) };
      }),
      ...extras
        .filter((ex) => !baseIds.has(String(ex.wine_id)))
        .map((ex) => {
          const key = String(ex.wine_id);
          const qty = overrides[key] !== undefined ? Math.max(0, Number(overrides[key])) : Number(ex.order_qty || 6);
          return { ...ex, order_qty: qty, unit_cost: Number(ex.unit_cost ?? ex.cost_price ?? 0) };
        }),
    ];

    const activeItems = mergedItems.filter((it) => it.order_qty > 0);
    const totalQty = activeItems.reduce((sum, it) => sum + Number(it.order_qty || 0), 0);
    const estAmount = activeItems.reduce((sum, it) => sum + Number(it.unit_cost || 0) * Number(it.order_qty || 0), 0);
    const missingCost = activeItems.some((it) => Number(it.unit_cost || 0) <= 0);

    const moqType = group.moq_type === 'amount' ? 'amount' : 'bottles';
    const moqValue = Number(group.moq_value ?? group.moq ?? 6);
    const meetsMoq = moqType === 'amount' ? estAmount >= moqValue : totalQty >= moqValue;
    const moqLabel = moqType === 'amount'
      ? `HK$${Math.round(moqValue).toLocaleString()}`
      : `${Math.round(moqValue)} ${langMode === 'en' ? 'btl' : '支'}`;

    const amountShort = Math.max(0, Math.round(moqValue - estAmount));
    const bottleShort = Math.max(0, Math.round(moqValue - totalQty));
    const restaurantName = workspace?.restaurant_name || workspace?.name || (langMode === 'en' ? 'our restaurant' : '本餐廳');
    const terms = group.credit_terms || '30 Days';

    const statusNoteZh = meetsMoq
      ? ''
      : moqType === 'amount'
        ? `（未達 M.O.Q，尚差約 HK$${amountShort.toLocaleString()}${missingCost ? '，部分酒款未填入貨價' : ''}）`
        : `（未達 M.O.Q，尚差 ${bottleShort} 支）`;

    const statusNoteEn = meetsMoq
      ? ''
      : moqType === 'amount'
        ? ` (Below MOQ, short ~HK$${amountShort.toLocaleString()}${missingCost ? ', some items missing cost' : ''})`
        : ` (Below MOQ, short ${bottleShort} btl)`;

    const lines = activeItems.map((it) => {
      const stockNum = Number(it.current_stock || 0);
      const stockLabel = Number.isInteger(stockNum) ? stockNum : stockNum.toFixed(1);
      return `- ${it.wine_name} (${it.vintage || 'NV'}) x ${it.order_qty} btl [Stock: ${stockLabel}]`;
    });

    const totalAmountText = estAmount > 0 ? ` (~HK$${Math.round(estAmount).toLocaleString()})` : '';

    const draftText = langMode === 'en'
      ? [
          `Hi ${supName},`,
          `Restock order from ${restaurantName} (${terms}, MOQ ${moqLabel}):`,
          ...lines,
          `Total: ${totalQty} btl${totalAmountText}${statusNoteEn}`,
          `Please confirm availability and delivery schedule. Thanks!`,
        ].join('\n')
      : [
          `你好 ${supName}，`,
          `我哋係 ${restaurantName}，以下為補貨落貨單（數期：${terms}，M.O.Q：${moqLabel}）：`,
          ...lines,
          `合計：${totalQty} 支${totalAmountText}${statusNoteZh}`,
          `麻煩確認存貨同送貨時間，唔該晒！`,
        ].join('\n');

    const digits = String(group.contact_whatsapp || '').replace(/\D/g, '');
    const waUrl = digits
      ? `https://wa.me/${digits.length === 8 ? `852${digits}` : digits}?text=${encodeURIComponent(draftText)}`
      : null;

    return {
      items: mergedItems,
      totalQty,
      estAmount,
      moqType,
      moqValue,
      moqLabel,
      meetsMoq,
      amountShort,
      bottleShort,
      draftText,
      waUrl,
    };
  }
  const [supplierSaveError, setSupplierSaveError] = useState('');
  const [savedToast, setSavedToast] = useState('');

  function showSavedToast(text = '已儲存') {
    setSavedToast(text);
    setTimeout(() => setSavedToast(''), 2000);
  }

  async function handleSaveSupplier() {
    /*__loader:handleSaveSupplier__*/
    beginBusy('儲存供應商設定中…');
    try {
    if (!workspace?.id || !editingSupplier) return;
    setSavingSupplier(true);
    setSupplierSaveError('');
    try {
      const res = await fetch('/api/somm-jr/suppliers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingSupplier.supplier_id || null,
          workspaceId: workspace.id,
          supplier_name: editingSupplier.supplier_name,
          contact_whatsapp: editingSupplier.contact_whatsapp,
          default_credit_terms: editingSupplier.credit_terms,
          moq_type: editingSupplier.moq_type,
          moq_value: editingSupplier.moq_value,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const msg = errData.error || '更新供應商設定失敗';
        setSupplierSaveError(msg);
        setStatusMessage(msg);
        return;
      }
      setStatusMessage(`已更新「${editingSupplier.supplier_name}」WhatsApp / MOQ 設定`);
      setEditingSupplier(null);
      showSavedToast('已儲存');
      await refreshWorkspaceData(workspace.id);
    } catch {
      setSupplierSaveError('網絡錯誤，更新供應商失敗');
      setStatusMessage('網絡錯誤，更新供應商失敗');
    } finally {
      setSavingSupplier(false);
    }
  
    } finally {
      endBusy();
    }
  }

  async function handleSaveStocktake(wine) {
    if (!workspace?.id || !wine?.id || savingWineId === wine.id) return;
    const prevStock = Number(wine.current_stock || 0);
    const rawCount = stocktakeDrafts[wine.id] ?? String(prevStock);
    const actual = Math.max(0, Number(rawCount));
    if (Number.isNaN(actual)) {
      setStatusMessage('請輸入有效的實際支數');
      return;
    }

    setSavingWineId(wine.id);
    try {
      if (actual < prevStock) {
        const res = await fetch('/api/somm-jr/sales', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            workspaceId: workspace.id,
            wineId: wine.id,
            mode: 'stocktake',
            countedStock: actual,
            note: 'panel_stocktake',
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || '盤點扣減失敗');
      } else {
        const res = await fetch('/api/somm-jr/wines', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: wine.id,
            workspaceId: workspace.id,
            current_stock: actual,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || '盤點更新失敗');
      }
      const diff = Number((actual - prevStock).toFixed(2));
      setStatusMessage(`「${wine.wine_name}」盤點已更新為 ${actual} 支（差額 ${diff >= 0 ? '+' : ''}${diff}）`);
      setStocktakeDrafts((prev) => {
        const next = { ...prev };
        delete next[wine.id];
        return next;
      });
      showSavedToast('已更新');
      await refreshWorkspaceData(workspace.id);
    } catch (err) {
      setStatusMessage(err?.message || '盤點儲存失敗');
    } finally {
      setSavingWineId(null);
    }
  }

  async function loadArchivedWines(wsId = workspace?.id) {
    if (!wsId) return;
    setLoadingArchived(true);
    try {
      const res = await fetch(`/api/somm-jr/wines?workspaceId=${encodeURIComponent(wsId)}&archived=1`);
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setArchivedWines(data.wines || []);
      }
    } finally {
      setLoadingArchived(false);
    }
  }

  async function handleRelistWine(wine) {
    if (!workspace?.id || !wine?.id) return;
    setSavingWineId(wine.id);
    try {
      const res = await fetch('/api/somm-jr/wines', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: wine.id,
          workspaceId: workspace.id,
          is_active: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '重新上架失敗');

      setStatusMessage(`已重新上架「${wine.wine_name}」`);
      showSavedToast('已重新上架');
      setArchivedWines((prev) => prev.filter((item) => item.id !== wine.id));
      await refreshWorkspaceData(workspace.id);
    } catch (err) {
      setStatusMessage(err?.message || '重新上架失敗');
    } finally {
      setSavingWineId(null);
    }
  }

  async function handleSaveWineEdit(wine) {
    if (!workspace?.id || !editingWine || editingWine.id !== wine.id) return;
    if (editingWine.supplier_id === '__new__' && !(editingWine.new_supplier_name || '').trim()) {
      setStatusMessage('請輸入新供應商名稱');
      return;
    }
    setSavingWineId(wine.id);
    try {
      const nextCost = editingWine.cost_price === '' ? null : Math.max(0, Number(editingWine.cost_price));
      const nextPrice = editingWine.menu_price === '' ? null : Math.max(0, Number(editingWine.menu_price));
      const nextThreshold = editingWine.reorder_threshold === '' ? null : Math.max(0, Math.round(Number(editingWine.reorder_threshold)));
      const nextGpb = editingWine.glasses_per_bottle === '' || editingWine.glasses_per_bottle === undefined
        ? 5
        : Math.min(20, Math.max(1, Math.round(Number(editingWine.glasses_per_bottle) || 5)));
      const nextBtgPrice = editingWine.btg_price === '' || editingWine.btg_price === undefined
        ? null
        : Math.max(0, Number(editingWine.btg_price));

      const res = await fetch('/api/somm-jr/wines', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: wine.id,
          workspaceId: workspace.id,
          cost_price: Number.isNaN(nextCost) ? null : nextCost,
          menu_price: Number.isNaN(nextPrice) ? null : nextPrice,
          reorder_threshold: Number.isNaN(nextThreshold) ? null : nextThreshold,
          supplier_id: editingWine.supplier_id && editingWine.supplier_id !== '__new__' ? editingWine.supplier_id : null,
          new_supplier_name: editingWine.supplier_id === '__new__' ? (editingWine.new_supplier_name || '').trim() : null,
          vintage: editingWine.vintage !== undefined ? editingWine.vintage.trim() : null,
          notes: editingWine.notes !== undefined ? editingWine.notes.trim() : null,
          glasses_per_bottle: Number.isNaN(nextGpb) ? 5 : nextGpb,
          btg_price: nextBtgPrice !== null && Number.isFinite(nextBtgPrice) && nextBtgPrice > 0 ? Math.round(nextBtgPrice * 100) / 100 : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '更新酒款資料失敗');

      setStatusMessage(`已更新「${wine.wine_name}」資料`);
      showSavedToast('已儲存');
      setEditingWine(null);
      await refreshWorkspaceData(workspace.id);
    } catch (err) {
      setStatusMessage(err?.message || '更新酒款資料失敗');
    } finally {
      setSavingWineId(null);
    }
  }

  async function handleClearOpenedBottle(wine) {
    if (!workspace?.id || !wine?.id) return;
    const gpb = getWineGpb(wine);
    const rem = getOpenedRemainderGlasses(wine.current_stock, gpb);
    if (rem <= 0) {
      setStatusMessage('呢款酒目前冇已開瓶餘杯需要報損');
      return;
    }
    const wastedBtl = Math.round((rem / gpb) * 100) / 100;
    const unitCost = Number(wine.cost_price || 0);
    const wastedCost = Math.round(wastedBtl * unitCost);
    const ok = window.confirm(
      `確定清空「${wine.wine_name}」已開瓶餘量？\n\n報損：${rem}/${gpb} 杯（約 ${wastedBtl} 支${unitCost > 0 ? ` · 成本約 HK$${wastedCost.toLocaleString()}` : ''}）\n庫存會歸回整數支數，並獨立記入「開瓶報損」（唔計入銷量或毛利）。`
    );
    if (!ok) return;

    setClearingWineId(wine.id);
    try {
      const res = await fetch('/api/somm-jr/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId: workspace.id,
          wineId: wine.id,
          mode: 'clear_opened',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '清空開瓶失敗');
      const costNote = Number(data.wastageCost || 0) > 0
        ? `（損耗成本約 HK$${Math.round(Number(data.wastageCost)).toLocaleString()}）`
        : '';
      setStatusMessage(`已報損「${wine.wine_name}」：${data.previousLabel} → ${data.currentLabel}${costNote}`);
      showSavedToast('已報損清空');
      await refreshWorkspaceData(workspace.id);
    } catch (err) {
      setStatusMessage(err?.message || '清空開瓶失敗');
    } finally {
      setClearingWineId(null);
    }
  }

  async function handleSupplementReceipt(inv, e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !workspace?.id || !inv?.id) return;

    setUploadingReceiptInvoiceId(inv.id);
    setStatusMessage('補上載單據中...');
    try {
      const prepared = await prepareInvoiceUpload(file);
      const upFile = prepared.file || prepared.blob || file;
      const fd = new FormData();
      fd.append('file', upFile, upFile.name || file.name || 'invoice.pdf');
      fd.append('workspaceId', workspace.id);

      const upRes = await fetch('/api/somm-jr/upload', {
        method: 'POST',
        body: fd,
      });
      const upData = await upRes.json().catch(() => ({}));
      if (!upRes.ok || !upData.url) {
        throw new Error(upData.error || '單據上載 R2 失敗（未取得連結）');
      }

      const patchRes = await fetch('/api/somm-jr/invoices', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceId: inv.id,
          workspaceId: workspace.id,
          receiptImageUrl: upData.url,
        }),
      });
      const patchData = await patchRes.json().catch(() => ({}));
      if (!patchRes.ok) {
        throw new Error(patchData.error || '寫入單據連結失敗');
      }

      setStatusMessage(`已為 ${inv.invoice_number ? `#${inv.invoice_number}` : '此發票'} 補上載單據`);
      showSavedToast('已補上載單據');
      await refreshWorkspaceData(workspace.id);
    } catch (err) {
      setStatusMessage(err?.message || '補上載單據失敗');
    } finally {
      setUploadingReceiptInvoiceId(null);
    }
  }

  async function handleReceiveInvoice(inv) {
    if (!workspace?.id || !inv?.id) return;
    setReceivingInvoiceId(inv.id);
    try {
      const res = await fetch('/api/somm-jr/invoices', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceId: inv.id,
          workspaceId: workspace.id,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '轉入庫存失敗');

      setStatusMessage(`已將發票 ${inv.invoice_number ? `#${inv.invoice_number}` : ''} 共 ${data.updatedCount || 0} 款酒轉入庫存`);
      showSavedToast('已轉入庫存');
      await refreshWorkspaceData(workspace.id);
    } catch (err) {
      setStatusMessage(err?.message || '轉入庫存失敗');
    } finally {
      setReceivingInvoiceId(null);
    }
  }

  async function handleVintageRoll(wine) {
    if (!workspace?.id || !wine?.id) return;
    const oldVintage = String(wine.vintage || 'NV').trim();
    const numericVintage = /^\d{4}$/.test(oldVintage) ? Number(oldVintage) : null;
    const suggestedVintage = numericVintage ? String(numericVintage + 1) : '';

    const nextVintageInput = typeof window !== 'undefined'
      ? window.prompt(`「${wine.wine_name}」目前年份為 ${oldVintage}。\n請輸入新年份（例如 ${suggestedVintage || '2023'} 或 NV）：`, suggestedVintage)
      : null;
    if (nextVintageInput === null) return;
    const nextVintage = nextVintageInput.trim();
    if (!nextVintage) {
      setStatusMessage('請輸入有效的新年份');
      return;
    }

    const currentCostStr = editingWine?.cost_price ?? (wine.cost_price != null ? String(wine.cost_price) : '');
    const nextCostInput = typeof window !== 'undefined'
      ? window.prompt(`新成本價（HK$，留空或保持不變）：`, currentCostStr)
      : currentCostStr;
    if (nextCostInput === null) return;
    const trimmedCost = nextCostInput.trim();
    const parsedCost = trimmedCost === '' ? null : Number(trimmedCost);
    if (trimmedCost !== '' && (Number.isNaN(parsedCost) || parsedCost < 0)) {
      setStatusMessage('成本價格式無效');
      return;
    }

    const todayTag = new Date().toISOString().slice(0, 10);
    const baseNotes = String((editingWine?.notes ?? wine.notes) || '').trim();
    const rollNote = `[舊年份 ${oldVintage} 已轉 ${todayTag}]`;
    const nextNotes = baseNotes ? `${baseNotes} ${rollNote}` : rollNote;

    setSavingWineId(wine.id);
    try {
      const payload = {
        id: wine.id,
        workspaceId: workspace.id,
        vintage: nextVintage,
        notes: nextNotes,
      };
      if (parsedCost !== null) payload.cost_price = parsedCost;

      const res = await fetch('/api/somm-jr/wines', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '換年份失敗');

      setStatusMessage(`已將「${wine.wine_name}」由 ${oldVintage} 轉為 ${nextVintage}（已保留賣速與歷史）`);
      showSavedToast(`已換年份：${nextVintage}`);
      setEditingWine(null);
      await refreshWorkspaceData(workspace.id);
    } catch (err) {
      setStatusMessage(err?.message || '換年份失敗');
    } finally {
      setSavingWineId(null);
    }
  }

  async function handleTogglePromoStatus(item) {
    if (!workspace?.id || !item?.wine_id) return;
    const nextStatus = item.sale_status === 'Promo' ? 'Active' : 'Promo';
    setTogglingPromoWineId(item.wine_id);
    try {
      const res = await fetch('/api/somm-jr/wines', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: item.wine_id,
          workspaceId: workspace.id,
          sale_status: nextStatus,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '更新促銷狀態失敗');

      setStatusMessage(
        nextStatus === 'Promo'
          ? `已將「${item.wine_name}」標記為 Promo（待促銷推銷）`
          : `已將「${item.wine_name}」恢復為 Active`
      );
      showSavedToast(nextStatus === 'Promo' ? '已標記 Promo' : '已恢復 Active');
      await refreshWorkspaceData(workspace.id);
    } catch (err) {
      setStatusMessage(err?.message || '更新促銷狀態失敗');
    } finally {
      setTogglingPromoWineId(null);
    }
  }

  async function handleArchiveWine(wine) {
    if (!workspace?.id || !wine?.id) return;
    if (typeof window !== 'undefined' && !window.confirm(`確定要將「${wine.wine_name}」下架停售嗎？（歷史利潤紀錄會保留）`)) {
      return;
    }
    setSavingWineId(wine.id);
    try {
      const res = await fetch('/api/somm-jr/wines', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: wine.id,
          workspaceId: workspace.id,
          is_active: false,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '下架失敗');

      setStatusMessage(`已下架「${wine.wine_name}」`);
      showSavedToast('已下架');
      setEditingWine(null);
      await refreshWorkspaceData(workspace.id);
    } catch (err) {
      setStatusMessage(err?.message || '下架失敗');
    } finally {
      setSavingWineId(null);
    }
  }

  async function handleSaveThreshold(wine) {
    if (!workspace?.id) return;
    const rawVal = thresholdDrafts[wine.id] ?? wine.reorder_threshold ?? 0;
    const nextThreshold = Math.max(0, Math.round(Number(rawVal || 0)));
    setSavingWineId(wine.id);
    try {
      const res = await fetch('/api/somm-jr/wines', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: wine.id,
          workspaceId: workspace.id,
          reorder_threshold: nextThreshold,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setStatusMessage(errData.error || '更新紅線失敗');
        return;
      }
      setStatusMessage(`已更新「${wine.wine_name}」紅線為 ${nextThreshold} 支`);
      showSavedToast('已儲存');
      await refreshWorkspaceData(workspace.id);
    } catch {
      setStatusMessage('網絡錯誤，更新紅線失敗');
    } finally {
      setSavingWineId(null);
    }
  }
  const [invoiceWineId, setInvoiceWineId] = useState('');
  const [invoiceBottles, setInvoiceBottles] = useState('6');
  const [invoiceCost, setInvoiceCost] = useState('');
  const [invoiceUploadMeta, setInvoiceUploadMeta] = useState(null);
  const [ocrItems, setOcrItems] = useState([]);
  const [showAddWine, setShowAddWine] = useState(false);
  const [newWineName, setNewWineName] = useState('');
  const [newWineVintage, setNewWineVintage] = useState('');
  const [newWineCost, setNewWineCost] = useState('');

  const [saleWineId, setSaleWineId] = useState('');
  const [saleMode, setSaleMode] = useState('deduct');
  const [saleQty, setSaleQty] = useState('1');
  const [saleUnit, setSaleUnit] = useState('bottle');
  const [saleStocktakeGlasses, setSaleStocktakeGlasses] = useState('0');
  const [clearingWineId, setClearingWineId] = useState(null);
  const [showPriceCreepDetail, setShowPriceCreepDetail] = useState(true);
  const [creepMinPct, setCreepMinPct] = useState(0.5);

  const t = COPY[lang];

  const refreshWorkspaceData = useCallback(async (wsId, currentLang = lang) => {
    if (!wsId) return;
    setLoading(true);
    try {
      const [winesRes, invRes, salesRes, alertsRes] = await Promise.all([
        fetch(`/api/somm-jr/wines?workspaceId=${encodeURIComponent(wsId)}`),
        fetch(`/api/somm-jr/invoices?workspaceId=${encodeURIComponent(wsId)}`),
        fetch(`/api/somm-jr/sales?workspaceId=${encodeURIComponent(wsId)}`),
        fetch(`/api/somm-jr/alerts?workspaceId=${encodeURIComponent(wsId)}&lang=${currentLang}`),
      ]);

      if (winesRes.ok) {
        const d = await winesRes.json();
        const list = d.wines || [];
        setWines(list);
        if (Array.isArray(d.suppliers)) setSuppliersList(d.suppliers);
        if (list[0]) {
          setInvoiceWineId((prev) => prev || String(list[0].id));
          setSaleWineId((prev) => prev || String(list[0].id));
        }
      }
      if (invRes.ok) {
        const d = await invRes.json();
        setInvoices(d.invoices || []);
      }
      if (salesRes.ok) {
        const d = await salesRes.json();
        setReport({
          summary: d.summary || { totalSoldBottles: 0, totalGrossProfit: 0, redAlertCount: 0 },
          items: d.items || [],
          monthly: Array.isArray(d.monthly) ? d.monthly : [],
          monthlyByWine: Array.isArray(d.monthlyByWine) ? d.monthlyByWine : [],
          velocity30d: d.velocity30d && typeof d.velocity30d === 'object' ? d.velocity30d : {},
          deadStock: d.deadStock && typeof d.deadStock === 'object' ? d.deadStock : null,
          wastageSummary: d.wastageSummary && typeof d.wastageSummary === 'object' ? d.wastageSummary : null,
        });
      }
      if (alertsRes.ok) {
        const d = await alertsRes.json();
        setAlerts({
          redAlertCount: d.redAlertCount || 0,
          redAlerts: d.redAlerts || [],
          supplierDrafts: d.supplierDrafts || [],
          dueInvoices: d.dueInvoices || [],
          priceCreepCount: d.priceCreepCount || 0,
          priceCreepTotalExtra: d.priceCreepTotalExtra || 0,
          priceCreepThresholdPct: d.priceCreepThresholdPct ?? 0.5,
          priceCreepAlerts: Array.isArray(d.priceCreepAlerts) ? d.priceCreepAlerts : [],
        });
      }
    } catch (err) {
      console.error(err);
      setStatusMessage('載入 Neon 資料失敗');
    } finally {
      setLoading(false);
    }
  }, [lang]);

  useEffect(() => {
    const savedPhone = typeof window !== 'undefined' ? localStorage.getItem('somm_jr_phone') : '';
    if (!savedPhone) return;
    setPhoneInput(savedPhone);
    fetch(`/api/somm-jr/workspace?phone=${encodeURIComponent(savedPhone)}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.user) setUser(d.user);
        if (d.activeWorkspace) {
          setWorkspace(d.activeWorkspace);
          refreshWorkspaceData(d.activeWorkspace.id, lang);
        }
      })
      .catch(() => {});
  }, [refreshWorkspaceData, lang]);

  async function handleRegisterOrLoad(e) {
    /*__loader:handleRegisterOrLoad__*/
    beginBusy('讀取餐廳工作區中…');
    try {
    e.preventDefault();
    const res = await fetch('/api/somm-jr/workspace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'register',
        full_name: nameInput,
        phone: phoneInput,
        restaurant_name: restaurantInput,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusMessage(data.error || '登記失敗');
      return;
    }
    localStorage.setItem('somm_jr_phone', data.user.phone);
    setUser(data.user);
    setWorkspace(data.activeWorkspace);
    setShowSwitchModal(false);
    setStatusMessage(`已連線：${data.activeWorkspace.restaurant_name}`);
    await refreshWorkspaceData(data.activeWorkspace.id);
  
    } finally {
      endBusy();
    }
  }

  async function handleSoftDeleteCurrent() {
    /*__loader:handleSoftDeleteCurrent__*/
    beginBusy('處理餐廳狀態中…');
    try {
    if (!user?.id || !workspace?.id) return;
    const res = await fetch('/api/somm-jr/workspace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'leave',
        userId: user.id,
        workspaceId: workspace.id,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusMessage(data.error || '軟刪除失敗');
      return;
    }
    setWorkspace(null);
    setWines([]);
    setInvoices([]);
    setShowSwitchModal(false);
    setStatusMessage(`已軟刪除「${data.removedWorkspace.restaurant_name}」，Neon 歷程已保留`);
  
    } finally {
      endBusy();
    }
  }

  async function handleCreateWorkspace() {
    /*__loader:handleCreateWorkspace__*/
    beginBusy('建立新餐廳工作區中…');
    try {
    if (!user?.id || !restaurantInput.trim()) {
      setStatusMessage('請先輸入新餐廳名稱');
      return;
    }
    const newName = restaurantInput.trim();
    if (workspace?.id) {
      await fetch('/api/somm-jr/workspace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'leave',
          userId: user.id,
          workspaceId: workspace.id,
        }),
      });
    }
    const res = await fetch('/api/somm-jr/workspace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_workspace',
        userId: user.id,
        restaurant_name: newName,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusMessage(data.error || '切換失敗');
      return;
    }
    setWorkspace(data.activeWorkspace);
    setWines([]);
    setInvoices([]);
    setRestaurantInput('');
    setShowSwitchModal(false);
    setStatusMessage(`已切換至：${data.activeWorkspace.restaurant_name}`);
    await refreshWorkspaceData(data.activeWorkspace.id);
  
    } finally {
      endBusy();
    }
  }

  async function handleInvoiceFileChange(e) {
    /*__loader:handleInvoiceFileChange__*/
    beginBusy('壓縮及 AI 辨識發票中…');
    try {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const prepared = await prepareInvoiceUpload(file);
      setInvoiceUploadMeta(prepared);
      const origKb = (prepared.originalSize / 1024).toFixed(0);
      const compKb = (prepared.compressedSize / 1024).toFixed(0);
      setStatusMessage(`已壓縮 (${origKb}KB → ${compKb}KB)，AI OCR 辨識發票中...`);

      const ocrFile = prepared.file || prepared.blob || file;
      const fd = new FormData();
      fd.append('file', ocrFile, ocrFile.name || file.name || 'invoice.jpg');

      const ocrRes = await fetch('/api/somm-jr/ocr', {
        method: 'POST',
        body: fd,
      });
      const ocrData = await ocrRes.json();

      if (!ocrRes.ok || !ocrData.ok) {
        setStatusMessage(
          `已壓縮 (${origKb}KB → ${compKb}KB)，OCR 未能辨識（${ocrData.error || '請手動確認'}）`
        );
        return;
      }

      if (ocrData.invoice_number) {
        setInvoiceNumber(String(ocrData.invoice_number));
        if (ocrData.supplier_name) setSupplierName(String(ocrData.supplier_name));
      }

      const rawItems = Array.isArray(ocrData.items) ? ocrData.items : [];
      if (rawItems.length === 0) {
        setOcrItems([]);
        setStatusMessage(
          `已壓縮 (${origKb}KB → ${compKb}KB)，OCR 未讀到酒款明細，請手動揀選`
        );
        return;
      }

      const mappedItems = rawItems.map((it, idx) => {
        const targetName = String(it.wine_name || '').trim().toLowerCase();
        const found = wines.find((w) => {
          const wName = String(w.wine_name || '').trim().toLowerCase();
          return wName && targetName && (wName.includes(targetName) || targetName.includes(wName));
        });
        return {
          _key: `${idx}-${Date.now()}`,
          checked: true,
          wine_name: String(it.wine_name || '').trim(),
          vintage: String(it.vintage || 'NV').trim() || 'NV',
          bottle_qty: Math.max(1, Math.round(Number(it.bottle_qty || 1))),
          unit_cost: Math.max(0, Number(it.unit_cost || 0)),
          matchedWineId: found ? String(found.id) : '',
        };
      });

      setOcrItems(mappedItems);
      const firstItem = mappedItems[0];
      if (firstItem.bottle_qty) setInvoiceBottles(String(firstItem.bottle_qty));
      if (firstItem.unit_cost > 0) setInvoiceCost(String(firstItem.unit_cost));

      if (firstItem.matchedWineId) {
        setInvoiceWineId(firstItem.matchedWineId);
        setShowAddWine(false);
      } else if (mappedItems.length === 1) {
        setNewWineName(firstItem.wine_name || '');
        setNewWineVintage(firstItem.vintage || 'NV');
        setNewWineCost(firstItem.unit_cost > 0 ? String(firstItem.unit_cost) : '');
        setShowAddWine(true);
      }

      const newCount = mappedItems.filter((x) => !x.matchedWineId).length;
      if (mappedItems.length > 1) {
        setStatusMessage(
          `OCR 已讀到 ${mappedItems.length} 款酒（${mappedItems.length - newCount} 款已配對、${newCount} 款將自動新增），確認後按「確認發票入貨」`
        );
      } else if (firstItem.matchedWineId) {
        setStatusMessage(`OCR 已自動配對：${firstItem.wine_name} × ${firstItem.bottle_qty} 支`);
      } else {
        setStatusMessage(`OCR 偵測到新酒款：${firstItem.wine_name}，按「確認發票入貨」即可自動新增並入貨`);
      }
    } catch (err) {
      setStatusMessage(err.message || '壓縮或 OCR 失敗');
    }
  
    } finally {
      endBusy();
    }
  }

    async function handleQuickAddWine() {
    /*__loader:handleQuickAddWine__*/
    beginBusy('新增酒款資料中…');
    try {
    if (!workspace?.id || !newWineName.trim()) {
      setStatusMessage('請先連接餐廳並輸入新酒名稱');
      return;
    }
    const costVal = Number(newWineCost || 0);
    const res = await fetch('/api/somm-jr/wines', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workspaceId: workspace.id,
        rows: [
          {
            '酒名': newWineName.trim(),
            '年份': newWineVintage.trim() || 'NV',
            '入貨價': costVal,
            '現有庫存': 0,
          },
        ],
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusMessage(data.error || '新增酒款失敗');
      return;
    }
    const refreshed = await fetch(`/api/somm-jr/wines?workspaceId=${encodeURIComponent(workspace.id)}`);
    if (refreshed.ok) {
      const d = await refreshed.json();
      const list = d.wines || [];
      setWines(list);
      const matched = list.find((w) => w.wine_name === newWineName.trim());
      if (matched) {
        setInvoiceWineId(String(matched.id));
        setSaleWineId(String(matched.id));
      }
    }
    if (costVal > 0) setInvoiceCost(String(costVal));
    setNewWineName('');
    setNewWineVintage('');
    setNewWineCost('');
    setShowAddWine(false);
    setStatusMessage(`已新增酒款：${newWineName.trim()}`);
  
    } finally {
      endBusy();
    }
  }

  async function handleConfirmInvoice(e) {
    /*__loader:handleConfirmInvoice__*/
    beginBusy('確認發票入貨寫入中…');
    try {
    e.preventDefault();
    if (!workspace?.id) {
      setStatusMessage('請先連接餐廳');
      return;
    }

    const activeOcrItems = ocrItems.filter((x) => x.checked && x.wine_name);
    const isBatchMode = activeOcrItems.length > 0;

    if (!isBatchMode && !invoiceWineId) {
      setStatusMessage('請先揀選酒款');
      return;
    }

    setLoading(true);
    setStatusMessage('上傳中...');
    try {
      let receiptUrl = invoiceUploadMeta?.url || null;
      let receiptKey = invoiceUploadMeta?.key || null;

      if (invoiceUploadMeta?.file) {
        const fd = new FormData();
        fd.append('file', invoiceUploadMeta.file, invoiceUploadMeta.file.name || 'invoice.jpg');
        fd.append('workspaceId', workspace.id);
        const upRes = await fetch('/api/somm-jr/upload', {
          method: 'POST',
          body: fd,
        });
        const upData = await upRes.json();
        if (!upRes.ok) {
          setStatusMessage(upData.error || 'Cloudflare R2 上載失敗');
          return;
        }
        receiptUrl = upData.url || null;
        receiptKey = upData.key || null;
      }

      let invoiceItemsPayload = [];
      let totalBottles = 0;

      if (isBatchMode) {
        const missingItems = activeOcrItems.filter((x) => !x.matchedWineId);
        let latestWines = wines;

        if (missingItems.length > 0) {
          const rows = missingItems.map((it) => ({
            '酒名': it.wine_name,
            '年份': it.vintage || 'NV',
            '入貨價': Number(it.unit_cost || 0),
            '現有庫存': 0,
          }));
          const addRes = await fetch('/api/somm-jr/wines', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ workspaceId: workspace.id, rows }),
          });
          if (!addRes.ok) {
            const addErr = await addRes.json().catch(() => ({}));
            setStatusMessage(addErr.error || '自動新增酒款失敗');
            return;
          }
          const wsRes = await fetch(`/api/somm-jr/workspace?workspaceId=${encodeURIComponent(workspace.id)}`);
          const wsData = await wsRes.json().catch(() => ({}));
          if (Array.isArray(wsData?.wines)) {
            latestWines = wsData.wines;
          } else {
            const wRes = await fetch(`/api/somm-jr/wines?workspaceId=${encodeURIComponent(workspace.id)}`);
            const wData = await wRes.json().catch(() => ({}));
            if (Array.isArray(wData?.wines)) latestWines = wData.wines;
            else if (Array.isArray(wData)) latestWines = wData;
          }
        }

        for (const it of activeOcrItems) {
          let wId = it.matchedWineId;
          if (!wId) {
            const tName = it.wine_name.trim().toLowerCase();
            const matched = latestWines.find((w) => {
              const wName = String(w.wine_name || '').trim().toLowerCase();
              return wName && (wName === tName || wName.includes(tName) || tName.includes(wName));
            });
            if (matched) wId = String(matched.id);
          }
          if (!wId) continue;
          const bQty = Math.max(0, Math.round(Number(it.bottle_qty || 0)));
          totalBottles += bQty;
          invoiceItemsPayload.push({
            wineId: wId,
            casesQty: 0,
            bottlesPerCase: 1,
            bottleQty: bQty,
            unitCost: Number(it.unit_cost || 0),
          });
        }

        if (invoiceItemsPayload.length === 0) {
          setStatusMessage('未能配對或新增任何酒款，請手動揀選');
          return;
        }
      } else {
        const bottleQty = Math.max(0, Math.round(Number(invoiceBottles || 0)));
        totalBottles = bottleQty;
        invoiceItemsPayload = [
          {
            wineId: invoiceWineId,
            casesQty: 0,
            bottlesPerCase: 1,
            bottleQty,
            unitCost: Number(invoiceCost || 0),
          },
        ];
      }

      const res = await fetch('/api/somm-jr/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          receiptImageUrl: receiptUrl,
          workspaceId: workspace.id,
          invoiceNumber: invoiceNumber || null,
          supplierName: supplierName.trim() || null,
          receiptUrl,
          receiptKey,
          items: invoiceItemsPayload,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMessage(data.error || '入貨失敗');
        return;
      }

      setInvoiceNumber('');
        setSupplierName('');
      setInvoiceCost('');
      setInvoiceUploadMeta(null);
      setOcrItems([]);
      setStatusMessage(
        isBatchMode
          ? `發票已批次入貨（${invoiceItemsPayload.length} 款，共 +${totalBottles} 支），庫存已更新`
          : `發票已入貨 (+${totalBottles} 支)，庫存已更新`
      );
      await refreshWorkspaceData(workspace.id);
    } catch (err) {
      setStatusMessage(err.message || '入貨處理失敗');
    } finally {
      setLoading(false);
    }
  
    } finally {
      endBusy();
    }
  }


  async function handleRecordSale(e) {
    /*__loader:handleRecordSale__*/
    beginBusy('記錄扣數／盤點中…');
    try {
    e.preventDefault();
    if (!workspace?.id || !saleWineId) return;

    let payload;
    if (saleMode === 'stocktake') {
      const fullBtl = Math.max(0, Math.round(Number(saleQty || 0) || 0));
      const remGls = Math.max(0, Math.round(Number(saleStocktakeGlasses || 0) || 0));
      payload = {
        workspaceId: workspace.id,
        wineId: saleWineId,
        mode: 'stocktake',
        countedBottles: fullBtl,
        countedGlasses: remGls,
      };
    } else if (saleUnit === 'glass') {
      const rawGlass = Number(saleQty);
      if (!Number.isFinite(rawGlass) || rawGlass < 1) {
        setStatusMessage('請輸入至少 1 杯');
        return;
      }
      const glassQty = Math.max(1, Math.round(rawGlass));
      payload = {
        workspaceId: workspace.id,
        wineId: saleWineId,
        mode: 'deduct',
        unit: 'glass',
        glassesSold: glassQty,
      };
    } else {
      const rawBtl = Number(saleQty);
      if (!Number.isFinite(rawBtl) || rawBtl <= 0) {
        setStatusMessage('請輸入大於 0 的扣減支數（例如 1、6 或 0.5）');
        return;
      }
      const btlQty = Math.max(0.01, Number(rawBtl.toFixed(2)));
      payload = {
        workspaceId: workspace.id,
        wineId: saleWineId,
        mode: 'deduct',
        unit: 'bottle',
        bottlesSold: btlQty,
      };
    }

    const res = await fetch('/api/somm-jr/sales', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setStatusMessage(data.error || '記錄銷量失敗');
      return;
    }
    const prevTxt = data.previousLabel || `${data.previousStock} 支`;
    const nextTxt = data.currentLabel || `${data.currentStock} 支`;
    const profitTxt = data.missingMenuPrice || data.estimatedGrossProfit === null
      ? '未設售價（暫緩計毛利）'
      : `毛利約 HK$${Number(data.estimatedGrossProfit || 0).toLocaleString()}`;
    setStatusMessage(`已更新庫存：${prevTxt} → ${nextTxt}（${profitTxt}）`);
    showSavedToast('已更新');
    await refreshWorkspaceData(workspace.id);
  
    } finally {
      endBusy();
    }
  }

  async function handleImportCsv(e) {
    /*__loader:handleImportCsv__*/
    beginBusy('匯入 CSV 酒單中…');
    try {
    const file = e.target.files?.[0];
    if (!file || !workspace?.id) return;
    const text = await file.text();
    const rows = parseCsvRows(text);
    if (rows.length === 0) {
      setStatusMessage('CSV 冇有效資料列');
      return;
    }
    const res = await fetch('/api/somm-jr/wines', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspaceId: workspace.id, rows }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusMessage(data.error || '匯入失敗');
      return;
    }
    setStatusMessage(`成功匯入／更新 ${data.importedCount} 款酒`);
    await refreshWorkspaceData(workspace.id);
  
    } finally {
      endBusy();
    }
  }

  function handleExportTemplate() {
    const headers = [
      '酒名', '年份', '容量', '酒類', '狀態', '入貨價', '餐廳售價',
      '供應商名稱', 'M.O.Q', '數期', '現有庫存', '安全紅線', '建議補貨量',
    ];
    const sample = ['Chablis 1er Cru', '2022', '750', 'White', 'Active', '240', '680', 'Jointek', '6', '30 Days', '4', '3', '6'];
    const csv = '\uFEFF' + headers.join(',') + '\n' + sample.join(',') + '\n';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'somm-jr-wines-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  const stockValue = wines.reduce(
    (sum, w) => sum + Number(w.current_stock || 0) * Number(w.cost_price || 0),
    0
  );

    useEffect(() => {
    setStockPage(1);
  }, [stockSearch, stockCategory, stockLowOnly]);

  useEffect(() => {
    if (activePanel === 'home') {
      document.body.style.overflow = '';
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [activePanel]);

  const isGlobalBusy =
    busyCount > 0 ||
    loading ||
    loadingArchived ||
    Boolean(savingWineId) ||
    Boolean(clearingWineId) ||
    Boolean(receivingInvoiceId) ||
    Boolean(uploadingReceiptInvoiceId) ||
    Boolean(togglingPromoWineId);

  const globalBusyMessage =
    busyCount > 0
      ? busyMessage
      : uploadingReceiptInvoiceId
        ? '壓縮及上載單據中…'
        : receivingInvoiceId
          ? '收貨入庫處理中…'
          : clearingWineId
            ? '清空開瓶報損中…'
            : togglingPromoWineId
              ? '更新促銷狀態中…'
              : savingWineId
                ? '儲存更新中…'
                : loadingArchived
                  ? '讀取已下架酒款中…'
                  : loading
                    ? '同步最新資料中…'
                    : '處理中，請稍候…';

  return (
    <div className="min-h-screen bg-[#070D1E] text-slate-100 pb-24">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-35 scale-105"
        style={{ backgroundImage: "url('/images/wine-evening-bg.jpg')" }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-gradient-to-b from-[#070D1E]/80 via-[#0A1329]/70 to-[#070D1E]/90"
      />

      <header className="sticky top-0 z-20 bg-[#0A1329]/95 backdrop-blur border-b border-[#1A2B54] px-4 py-3">
        <div className="max-w-md mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold tracking-wide text-[#F0D283]">Somm Jr.</h1>
            <p className="text-[11px] text-slate-400">{t.subtitle}</p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowManualModal(true)}
            title={lang === 'en' ? 'User Guide' : '使用手冊'}
            aria-label={lang === 'en' ? 'User Guide' : '使用手冊'}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[#0D1830] border border-[#D4AF37]/45 text-[11px] font-semibold text-[#F0D283] hover:bg-[#142347] hover:border-[#F0D283] transition"
          >
            <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
              <line x1="8" y1="7" x2="16" y2="7" />
              <line x1="8" y1="11" x2="13" y2="11" />
            </svg>
            <span>{lang === 'en' ? 'Guide' : '如何使用'}</span>
          </button>
          <button
            type="button"
            onClick={() => setLang((prev) => (prev === 'zh' ? 'en' : 'zh'))}
            className="px-3 py-1 rounded-full text-xs font-semibold border border-[#D4AF37]/50 bg-[#111E3D] text-[#F0D283]"
          >
            {lang === 'zh' ? '繁 / EN' : 'EN / 繁'}
          </button>
        </div>
        </div>
      </header>

      <main className="relative z-10 max-w-md mx-auto px-4 py-4 space-y-3.5">
      {loading && wines.length === 0 && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#070D1E]/90 backdrop-blur-sm">
          <div className="relative h-14 w-14">
            <div className="absolute inset-0 rounded-full border-4 border-[#D4AF37]/20" />
            <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-[#D4AF37] border-r-[#F0D283] animate-spin" />
          </div>
          <p className="mt-4 text-sm font-semibold tracking-wide text-[#F0D283]">
            載入酒單數據中...
          </p>
        </div>
      )}
        <section className="rounded-2xl bg-gradient-to-br from-[#0E1B38]/95 to-[#162952]/95 border border-[#D4AF37]/40 p-4 shadow-lg">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-slate-300">{t.managing}</p>
              <p className="text-base font-bold text-[#F0D283] mt-0.5">
                {workspace?.restaurant_name || '未連接餐廳（請按右掣登記）'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSwitchModal(true)}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#D4AF37]/15 text-[#F0D283] border border-[#D4AF37]/50"
            >
              {t.switchBtn}
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-[#253C73] text-center">
            <div className="rounded-xl bg-[#070D1E]/70 py-2">
              <p className="text-[10px] text-slate-400">{t.profit}</p>
              <p className="text-xs font-bold text-[#F0D283] mt-0.5">
                ${Number(report.summary.totalGrossProfit || 0).toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl bg-[#070D1E]/70 py-2">
              <p className="text-[10px] text-slate-400">{t.stockValue}</p>
              <p className="text-xs font-bold text-slate-100 mt-0.5">
                ${Math.round(stockValue).toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl bg-red-950/60 border border-red-500/30 py-2">
              <p className="text-[10px] text-red-300">{t.redAlert}</p>
              <p className="text-xs font-bold text-red-400 mt-0.5">{alerts.redAlertCount}</p>
            </div>
          </div>
        </section>

        {statusMessage && (
          <div className="rounded-xl bg-[#111E3D]/95 border border-[#D4AF37]/40 px-3.5 py-2.5 text-xs text-[#F0D283]">
            {loading ? (statusMessage || '上傳中...') : statusMessage}
          </div>
        )}

        <div className="rounded-2xl bg-gradient-to-r from-[#132449]/95 to-[#1D3566]/95 border-2 border-[#D4AF37]/70 p-4 space-y-3">
          <div>
            <p className="text-base font-bold text-[#F0D283]">{t.scanTitle}</p>
            <p className="text-xs text-slate-300 mt-0.5">{t.scanDesc}</p>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="cursor-pointer flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#D4AF37] text-[#070D1E] text-xs font-bold hover:bg-[#F0D283] transition">
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                <circle cx="12" cy="13" r="3" />
              </svg>
              <span>{lang === 'en' ? 'Take Photo' : '拍照'}</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleInvoiceFileChange}
                className="hidden"
              />
            </label>
            <label className="cursor-pointer flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#070D1E]/90 border border-[#D4AF37]/60 text-[#F0D283] text-xs font-bold hover:bg-[#142347] transition">
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </svg>
              <span>{lang === 'en' ? 'Upload File' : '上傳檔案'}</span>
              <input
                type="file"
                accept="image/*,application/pdf"
                onChange={handleInvoiceFileChange}
                className="hidden"
              />
            </label>
          </div>
        </div>

        <form onSubmit={handleConfirmInvoice} className="rounded-2xl bg-[#0D1830]/95 border border-[#1E3361] p-3.5 space-y-2">
          {ocrItems.length > 1 && (
            <div className="rounded-xl bg-[#070D1E]/90 border border-[#D4AF37]/40 p-2.5 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-[#F0D283]">
                  OCR 多款清單（已選 {ocrItems.filter((x) => x.checked).length} / {ocrItems.length} 款）
                </span>
                <button
                  type="button"
                  onClick={() => setOcrItems([])}
                  className="text-slate-400 hover:text-slate-200"
                >
                  清除清單
                </button>
              </div>
              <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
                {ocrItems.map((it, idx) => (
                  <div
                    key={it._key}
                    className="rounded-lg bg-[#0D1830] border border-[#253C73] p-2 space-y-1"
                  >
                    <label className="flex items-start gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={it.checked}
                        onChange={(e) => {
                          const next = [...ocrItems];
                          next[idx] = { ...next[idx], checked: e.target.checked };
                          setOcrItems(next);
                        }}
                        className="mt-0.5 accent-[#D4AF37]"
                      />
                      <span className="flex-1 text-slate-100 leading-snug">
                        <span className="font-semibold">{it.wine_name}</span>{' '}
                        <span className="text-slate-400">({it.vintage})</span>
                      </span>
                      <span
                        className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                          it.matchedWineId
                            ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/40'
                            : 'bg-amber-950 text-amber-300 border border-amber-500/40'
                        }`}
                      >
                        {it.matchedWineId ? '已配對' : '自動新增'}
                      </span>
                    </label>
                    <div className="grid grid-cols-2 gap-1.5 pl-5">
                      <input
                        type="number"
                        min="1"
                        value={it.bottle_qty}
                        onChange={(e) => {
                          const next = [...ocrItems];
                          next[idx] = { ...next[idx], bottle_qty: Math.max(1, Number(e.target.value || 1)) };
                          setOcrItems(next);
                        }}
                        placeholder="支數"
                        className="rounded-md bg-[#070D1E] border border-[#253C73] px-2 py-1 text-[11px]"
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={it.unit_cost}
                        onChange={(e) => {
                          const next = [...ocrItems];
                          next[idx] = { ...next[idx], unit_cost: Math.max(0, Number(e.target.value || 0)) };
                          setOcrItems(next);
                        }}
                        placeholder="單支價"
                        className="rounded-md bg-[#070D1E] border border-[#253C73] px-2 py-1 text-[11px]"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-[#F0D283]">
              {invoiceUploadMeta ? `已壓縮發票（${(invoiceUploadMeta.compressedSize / 1024).toFixed(0)}KB）` : '快速發票入貨確認'}
            </p>
            {ocrItems.length <= 1 && (
            <button
              type="button"
              onClick={() => setShowAddWine((prev) => !prev)}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#132346] border border-[#D4AF37]/50 text-[#F0D283]"
            >
              {showAddWine ? '收起' : '+ 新增酒款'}
            </button>
          )}
          </div>
          {ocrItems.length <= 1 && showAddWine && (
            <div className="rounded-xl bg-[#070D1E]/90 border border-[#D4AF37]/40 p-2.5 space-y-2">
              <div className="grid grid-cols-3 gap-1.5">
                <input
                  type="text"
                  value={newWineName}
                  onChange={(e) => setNewWineName(e.target.value)}
                  placeholder="新酒名稱"
                  className="col-span-2 rounded-lg bg-[#0D1830] border border-[#253C73] px-2 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={newWineVintage}
                  onChange={(e) => setNewWineVintage(e.target.value)}
                  placeholder="年份"
                  className="rounded-lg bg-[#0D1830] border border-[#253C73] px-2 py-1.5 text-xs"
                />
              </div>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  min="0"
                  value={newWineCost}
                  onChange={(e) => setNewWineCost(e.target.value)}
                  placeholder="入貨價 ($)"
                  className="w-28 rounded-lg bg-[#0D1830] border border-[#253C73] px-2 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={handleQuickAddWine}
                  className="flex-1 py-1.5 rounded-lg text-xs font-bold bg-[#D4AF37] text-[#070D1E]"
                >
                  加入並選中
                </button>
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <select
              value={invoiceWineId}
              onChange={(e) => setInvoiceWineId(e.target.value)}
              className="rounded-xl bg-[#070D1E] border border-[#253C73] px-2.5 py-2 text-xs"
            >
              <option value="">揀選酒款</option>
              {wines.map((w) => (
                <option key={w.id} value={w.id}>{w.wine_name} ({w.vintage || 'NV'})</option>
              ))}
            </select>
            <input
              type="text"
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              placeholder="發票號碼"
              className="rounded-xl bg-[#070D1E] border border-[#253C73] px-2.5 py-2 text-xs"
            />
          <input
            type="text"
            list="known-suppliers"
            value={supplierName}
            onChange={(e) => setSupplierName(e.target.value)}
            placeholder="供應商（OCR 預填，可更改）"
            className="rounded-xl bg-[#070D1E] border border-[#253C73] px-2.5 py-2 text-xs"
          />
          <datalist id="known-suppliers">
            {Array.from(
              new Set([
                ...wines.map((w) => w.supplier_name),
                ...invoices.map((i) => i.supplier_name),
                ...report.items.map((r) => r.supplier_name),
              ].filter((n) => n && n !== '未指定供應商'))
            ).map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
                        <div className="flex items-center rounded-xl bg-[#070D1E] border border-[#253C73] px-2.5">
              <input
                type="number"
                min="0"
                step="1"
                value={invoiceBottles}
                onChange={(e) => setInvoiceBottles(e.target.value)}
                placeholder="入貨支數"
                className="w-full bg-transparent py-2 text-xs focus:outline-none"
              />
              <span className="text-[11px] text-slate-400 shrink-0 ml-1">支</span>
            </div>
            <input
              type="number"
              value={invoiceCost}
              onChange={(e) => setInvoiceCost(e.target.value)}
              placeholder="單支入貨價"
              className="rounded-xl bg-[#070D1E] border border-[#253C73] px-2.5 py-2 text-xs"
            />
          </div>
                    <button
            type="button"
            onClick={() => {
              const targetWine = wines.find((w) => String(w.id) === String(invoiceWineId));
              if (!targetWine) {
                setStatusMessage('請先揀一款酒，再撳「+ 加多一款酒」');
                return;
              }
              const qty = Math.max(1, Math.round(Number(invoiceBottles || 1)));
              const cost = Math.max(0, Number(invoiceCost || targetWine.cost_price || 0));
              const nextItem = {
                checked: true,
                wine_name: targetWine.wine_name,
                vintage: targetWine.vintage || 'NV',
                bottle_qty: qty,
                unit_cost: cost,
                matchedWineId: targetWine.id,
              };
              setOcrItems((prev) => [...prev, nextItem]);
              setInvoiceWineId('');
              setInvoiceBottles('6');
              setInvoiceCost('');
              setStatusMessage(`已加入「${targetWine.wine_name}」到同一張發票清單（共 ${ocrItems.length + 1} 款）`);
            }}
            className="w-full rounded-xl bg-[#142347] border border-[#D4AF37]/35 py-2 text-xs font-semibold text-[#F0D283] hover:bg-[#1E3361] transition"
          >
            + 加多一款酒去同一張發票{ocrItems.filter((x) => x.checked && x.wine_name).length > 0 ? `（已加 ${ocrItems.filter((x) => x.checked && x.wine_name).length} 款）` : ''}
          </button>
<button
            type="submit"
            className="w-full py-2 rounded-xl text-xs font-bold bg-[#D4AF37] text-[#070D1E]"
          >
            {loading
              ? '上傳中...'
              : ocrItems.filter((x) => x.checked && x.wine_name).length > 1
                ? `確認發票入貨（共 ${ocrItems.filter((x) => x.checked && x.wine_name).length} 款）`
                : t.confirmInvoice}
          </button>
        </form>

        <form noValidate onSubmit={handleRecordSale} className="rounded-2xl bg-[#0D1830]/95 border border-[#1E3361] p-3.5 space-y-2">
          <p className="text-xs font-bold text-slate-100">{t.salesTitle}</p>
            {(() => {
              const selWine = wines.find((w) => String(w.id) === String(saleWineId));
              const selGpb = getWineGpb(selWine);
              const selTotalGls = selWine ? stockToTotalGlasses(selWine.current_stock, selGpb) : 0;
              const selFullBtl = Math.floor(selTotalGls / selGpb);
              const selRemGls = selTotalGls % selGpb;
              const selBtg = selWine ? getBtgStats(selWine.cost_price, selWine.btg_price, selGpb) : null;
              const isClearingSel = selWine && clearingWineId === selWine.id;

              return (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    <select
                      value={saleWineId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setSaleWineId(nextId);
                        if (saleMode === 'stocktake') {
                          const nw = wines.find((item) => String(item.id) === String(nextId));
                          if (nw) {
                            const ng = getWineGpb(nw);
                            const nt = stockToTotalGlasses(nw.current_stock, ng);
                            setSaleQty(String(Math.floor(nt / ng)));
                            setSaleStocktakeGlasses(String(nt % ng));
                          }
                        }
                      }}
                      className="col-span-2 rounded-xl bg-[#070D1E] border border-[#253C73] px-2.5 py-2 text-xs"
                    >
                      <option value="">揀選酒款</option>
                      {wines.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.wine_name}（存：{formatBottleGlass(w.current_stock, getWineGpb(w))}）
                        </option>
                      ))}
                    </select>
                    <select
                      value={saleMode}
                      onChange={(e) => {
                        const nextMode = e.target.value;
                        setSaleMode(nextMode);
                        if (nextMode === 'stocktake' && selWine) {
                          setSaleQty(String(selFullBtl));
                          setSaleStocktakeGlasses(String(selRemGls));
                        } else if (nextMode === 'deduct') {
                          setSaleQty('1');
                        }
                      }}
                      className="rounded-xl bg-[#070D1E] border border-[#253C73] px-2 py-2 text-xs"
                    >
                      <option value="deduct">扣銷量</option>
                      <option value="stocktake">盤點反推</option>
                    </select>
                  </div>

                  {selWine && (
                    <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg bg-[#070D1E]/75 border border-[#1E3361] px-2.5 py-1.5 text-[10px]">
                      <span className="text-slate-300">
                        現存 <strong className="text-[#F0D283]">{formatBottleGlass(selWine.current_stock, selGpb)}</strong>
                        <span className="text-slate-500">（{selGpb} 杯/支）</span>
                        {Number(selWine.btg_price || 0) > 0 && selBtg?.gpPercent !== null && (
                          <span className="text-sky-300"> · 杯賣 HK${Math.round(Number(selWine.btg_price))}（GP {selBtg.gpPercent}%）</span>
                        )}
                      </span>
                      {selRemGls > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-amber-200 font-semibold">
                          開瓶餘 {selRemGls}/{selGpb} 杯
                        </span>
                      )}
                    </div>
                  )}

                  {saleMode === 'deduct' ? (
                    <>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <div className="inline-flex rounded-xl bg-[#070D1E] border border-[#253C73] p-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setSaleUnit('bottle');
                              setSaleQty('1');
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition ${
                              saleUnit === 'bottle'
                                ? 'bg-[#D4AF37]/25 text-[#F0D283]'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            支
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSaleUnit('glass');
                              setSaleQty('1');
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition ${
                              saleUnit === 'glass'
                                ? 'bg-sky-500/25 text-sky-200'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            杯
                          </button>
                        </div>

                        {saleUnit === 'glass' && (
                          <div className="flex items-center gap-1">
                            {[1, 2, 3, 4].map((g) => (
                              <button
                                key={g}
                                type="button"
                                onClick={() => setSaleQty(String(g))}
                                className={`px-2 py-1 rounded-lg text-[10px] font-semibold border transition ${
                                  String(saleQty) === String(g)
                                    ? 'bg-sky-500/25 border-sky-400/60 text-sky-200'
                                    : 'bg-[#070D1E] border-[#253C73] text-slate-300 hover:border-sky-400/40'
                                }`}
                              >
                                +{g}杯
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex gap-2">
                        <div className="flex items-center w-28 rounded-xl bg-[#070D1E] border border-[#253C73] px-2.5">
                          <input
                            type="number"
                            step={saleUnit === 'glass' ? '1' : '0.1'}
                            min={saleUnit === 'glass' ? '1' : '0'}
                            value={saleQty}
                            onChange={(e) => setSaleQty(e.target.value)}
                            className="w-full bg-transparent py-2 text-xs focus:outline-none"
                          />
                          <span className="text-[11px] text-slate-400 shrink-0 ml-1">
                            {saleUnit === 'glass' ? '杯' : '支'}
                          </span>
                        </div>

                        <button
                          type="submit"
                          className="flex-1 py-2 rounded-xl text-xs font-semibold bg-[#132346] border border-[#D4AF37]/50 text-[#F0D283]"
                        >
                          {saleUnit === 'glass' ? `扣減 ${Math.max(1, Math.round(Number(saleQty || 1)))} 杯` : t.saveSale}
                        </button>

                        {selWine && selRemGls > 0 && (
                          <button
                            type="button"
                            disabled={isClearingSel}
                            onClick={() => handleClearOpenedBottle(selWine)}
                            title={`清空開瓶報損（${selRemGls}/${selGpb} 杯）`}
                            className="px-2.5 py-2 rounded-xl bg-rose-500/15 border border-rose-400/45 text-rose-200 hover:bg-rose-500/25 disabled:opacity-50 inline-flex items-center justify-center shrink-0"
                          >
                            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M3 6h18" />
                              <path d="M8 6V4h8v2" />
                              <path d="M19 6l-1 14H6L5 6" />
                              <path d="M10 11v6" />
                              <path d="M14 11v6" />
                            </svg>
                          </button>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="flex gap-2">
                      <div className="flex items-center w-24 rounded-xl bg-[#070D1E] border border-[#253C73] px-2">
                        <input
                          type="number"
                          step="1"
                          min="0"
                          value={saleQty}
                          onChange={(e) => setSaleQty(e.target.value)}
                          className="w-full bg-transparent py-2 text-xs focus:outline-none"
                        />
                        <span className="text-[11px] text-slate-400 shrink-0 ml-1">支</span>
                      </div>
                      <div className="flex items-center w-24 rounded-xl bg-[#070D1E] border border-[#253C73] px-2">
                        <input
                          type="number"
                          step="1"
                          min="0"
                          value={saleStocktakeGlasses}
                          onChange={(e) => setSaleStocktakeGlasses(e.target.value)}
                          className="w-full bg-transparent py-2 text-xs focus:outline-none"
                        />
                        <span className="text-[11px] text-slate-400 shrink-0 ml-1">杯</span>
                      </div>
                      <button
                        type="submit"
                        className="flex-1 py-2 rounded-xl text-xs font-semibold bg-[#132346] border border-[#D4AF37]/50 text-[#F0D283]"
                      >
                        儲存盤點
                      </button>
                      {selWine && selRemGls > 0 && (
                        <button
                          type="button"
                          disabled={isClearingSel}
                          onClick={() => handleClearOpenedBottle(selWine)}
                          title={`清空開瓶報損（${selRemGls}/${selGpb} 杯）`}
                          className="px-2.5 py-2 rounded-xl bg-rose-500/15 border border-rose-400/45 text-rose-200 hover:bg-rose-500/25 disabled:opacity-50 inline-flex items-center justify-center shrink-0"
                        >
                          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M3 6h18" />
                            <path d="M8 6V4h8v2" />
                            <path d="M19 6l-1 14H6L5 6" />
                            <path d="M10 11v6" />
                            <path d="M14 11v6" />
                          </svg>
                        </button>
                      )}
                    </div>
                  )}
                </>
              );
            })()}
          </form>

        <section className="rounded-2xl bg-[#0D1830]/95 border border-[#1E3361] p-4">
          <p className="text-sm font-bold text-[#F0D283]">{t.excelTitle}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">{t.excelDesc}</p>
          <div className="grid grid-cols-2 gap-2.5 mt-3">
            <label className="py-2 rounded-xl text-xs font-semibold bg-[#132346] border border-[#2A4682] text-slate-100 text-center cursor-pointer">
              {t.importBtn}
              <input type="file" accept=".csv,text/csv" onChange={handleImportCsv} className="hidden" />
            </label>
            <button
              type="button"
              onClick={handleExportTemplate}
              className="py-2 rounded-xl text-xs font-semibold bg-[#132346] border border-[#D4AF37]/40 text-[#F0D283]"
            >
              {t.exportBtn}
            </button>
          </div>
        </section>

        <section className="rounded-2xl bg-red-950/60 border border-red-500/40 p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-red-300">{t.bannerTitle} ({alerts.redAlertCount})</p>
              <p className="text-[11px] text-slate-200 mt-0.5">
                {alerts.redAlerts.slice(0, 2).map((a) => `${a.wine_name} (${Math.round(Number(a.current_stock || 0))} 支)`).join(' · ') || t.noData}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActivePanel(activePanel === 'stock' ? 'home' : 'stock')}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-red-500/20 text-red-200 border border-red-400/40 shrink-0"
            >
              {t.bannerCta}
            </button>
          </div>
          {activePanel === 'stock' && alerts.supplierDrafts.map((d) => (
          <div key={d.supplier_name} className="rounded-xl bg-[#070D1E]/85 border border-red-500/30 p-3 text-[11px] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold text-slate-100 truncate">{d.supplier_name}</p>
                <p className="text-[10px] text-slate-400">
                  合計 {d.total_suggested_qty} 支{d.estimated_total_amount > 0 ? ` (~HK$${Math.round(d.estimated_total_amount).toLocaleString()})` : ''} · M.O.Q {d.moq_label || d.moq} · {d.credit_terms || '30 Days'}
                </p>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 border ${
                  d.meets_moq
                    ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                    : 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                }`}
              >
                {d.meets_moq ? '已達 MOQ' : '未達 MOQ'}
              </span>
            </div>

            <pre className="whitespace-pre-wrap text-slate-200 font-sans bg-[#0D1830]/70 border border-[#1E3361] rounded-lg p-2.5 leading-relaxed">
              {d.whatsapp_draft}
            </pre>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(d.whatsapp_draft);
                  setStatusMessage(`已複製 ${d.supplier_name} 落貨草稿`);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#D4AF37] text-[#070D1E] font-semibold hover:bg-[#F0D283] transition"
              >
                {t.copyDraft}
              </button>

              {d.whatsapp_url && (
                        <a
                          href={d.whatsapp_url}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600/90 text-white font-semibold hover:bg-emerald-500 transition"
                        >
                          開 WhatsApp 落貨 →
                        </a>
                      )}
                      <button
                          type="button"
                          onClick={() =>
                            setEditingSupplier({
                              supplier_id: d.supplier_id || null,
                              supplier_name: d.supplier_name,
                              contact_whatsapp: d.contact_whatsapp || '',
                              credit_terms: d.credit_terms || '30 Days',
                              moq_type: d.moq_type === 'amount' ? 'amount' : 'bottles',
                              moq_value: String(d.moq_value ?? d.moq ?? 6),
                            })
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-[#142347] border border-[#2A4682] text-slate-200 font-semibold hover:text-white transition"
                        >
                          編輯供應商 / MOQ
                        </button>
                      </div>
                    </div>
                  ))}
              {editingSupplier && (
                <div
                  className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
                  onClick={() => setEditingSupplier(null)}
                >
                  <div
                    className="w-full max-w-sm rounded-2xl bg-[#0D1830] border border-[#D4AF37]/40 p-4 space-y-3 text-xs"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between">
                      <p className="font-bold text-sm text-[#F0D283]">編輯供應商設定</p>
                      <button
                        type="button"
                        onClick={() => setEditingSupplier(null)}
                        className="px-2 py-1 rounded-lg bg-[#142347] text-[10px] text-slate-300"
                      >
                        關閉
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-300 font-semibold">{editingSupplier.supplier_name}</p>

                    <div className="space-y-1">
                      <label className="text-[10px] text-slate-400">WhatsApp 號碼（8 位自動加 852）</label>
                      <input
                        type="tel"
                        placeholder="例：91234567"
                        value={editingSupplier.contact_whatsapp}
                        onChange={(e) => setEditingSupplier((p) => ({ ...p, contact_whatsapp: e.target.value }))}
                        className="w-full rounded-lg bg-[#070D1E] border border-[#253C73] px-2.5 py-2 text-xs text-slate-100"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] text-slate-400">預設數期</label>
                      <input
                        type="text"
                        placeholder="例：30 Days / COD"
                        value={editingSupplier.credit_terms}
                        onChange={(e) => setEditingSupplier((p) => ({ ...p, credit_terms: e.target.value }))}
                        className="w-full rounded-lg bg-[#070D1E] border border-[#253C73] px-2.5 py-2 text-xs text-slate-100"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label className="text-[10px] text-slate-400">MOQ 類型</label>
                        <select
                          value={editingSupplier.moq_type}
                          onChange={(e) => setEditingSupplier((p) => ({ ...p, moq_type: e.target.value }))}
                          className="w-full rounded-lg bg-[#070D1E] border border-[#253C73] px-2 py-2 text-xs text-slate-100"
                        >
                          <option value="bottles">按支數</option>
                          <option value="amount">按金額 (HK$)</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] text-slate-400">
                          {editingSupplier.moq_type === 'amount' ? 'MOQ 金額 (HK$)' : 'MOQ 支數'}
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={editingSupplier.moq_value}
                          onChange={(e) => setEditingSupplier((p) => ({ ...p, moq_value: e.target.value }))}
                          className="w-full rounded-lg bg-[#070D1E] border border-[#253C73] px-2.5 py-2 text-xs text-slate-100"
                        />
                      </div>
                    </div>

                    {supplierSaveError && (
                      <p className="text-[11px] text-red-300 bg-red-950/60 border border-red-500/40 rounded-lg px-2.5 py-1.5">
                        {supplierSaveError}
                      </p>
                    )}

                    <button
                      type="button"
                      disabled={savingSupplier}
                      onClick={handleSaveSupplier}
                      className="w-full py-2 rounded-xl bg-[#D4AF37] text-[#070D1E] font-bold hover:bg-[#F0D283] disabled:opacity-50"
                    >
                      {savingSupplier ? '儲存中...' : '儲存供應商設定'}
                    </button>
                  </div>
                </div>
              )}
            </section>
        {activePanel === 'stock' && (
          <div id="stock-panel-scroll" className="fixed inset-0 z-30 bg-[#070D1E] overflow-y-auto px-4 pt-5 pb-28">
            <div className="max-w-lg mx-auto space-y-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-bold text-base text-[#F0D283]">酒單庫存與紅線設定</h2>
                  <p className="text-[11px] text-slate-400">{workspace?.restaurant_name || workspace?.name || 'Somm Jr.'}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setActivePanel('home')}
                  className="px-3 py-1.5 rounded-lg bg-[#142347] border border-[#2A4682] text-slate-200 font-semibold text-[11px] hover:text-white transition shrink-0"
                >
                  返回主頁
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="rounded-xl bg-[#0D1830] border border-[#1E3361] p-2.5">
                  <p className="text-[10px] text-slate-400">酒款總數</p>
                  <p className="text-base font-bold text-slate-100 mt-0.5">{wines.length}</p>
                </div>
                <div className="rounded-xl bg-[#0D1830] border border-red-500/40 p-2.5">
                  <p className="text-[10px] text-red-300">觸發紅線</p>
                  <p className="text-base font-bold text-red-400 mt-0.5">{alerts.redAlertCount || 0}</p>
                </div>
              </div>

              <div className="rounded-2xl bg-[#0D1830]/95 border border-[#1E3361] overflow-hidden">
                <div className="px-3 py-2.5 bg-[#070D1E]/80 border-b border-[#1E3361] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div id="stock-filter-toolbar" className="space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                        type="text"
                        value={stockSearch}
                        onChange={(e) => setStockSearch(e.target.value)}
                        placeholder="搜尋酒名 / 供應商 / 年份"
                        className="flex-1 min-w-[140px] rounded-lg bg-[#0B1633] border border-[#253C73] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#D4AF37]"
                      />
                    <select
                        value={stockCategory}
                        onChange={(e) => setStockCategory(e.target.value)}
                        className="rounded-lg bg-[#0B1633] border border-[#253C73] px-2 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-[#D4AF37]"
                      >
                        <option value="All">全部分類</option>
                        <option value="Red">Red 紅酒</option>
                        <option value="White">White 白酒</option>
                        <option value="Sparkling">Sparkling 氣泡</option>
                        <option value="Rosé">Rosé 粉紅</option>
                        <option value="Sweet">Sweet 甜酒</option>
                        <option value="Sake">Sake 清酒</option>
                        <option value="Other">Other 其他</option>
                      </select>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                        type="button"
                        onClick={() => setStockLowOnly((prev) => !prev)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition w-full justify-center text-center whitespace-nowrap ${
                          stockLowOnly
                            ? 'bg-red-500/20 border-red-400/50 text-red-200'
                            : 'bg-[#0B1633] border-[#253C73] text-slate-300 hover:border-[#D4AF37]/50 hover:text-[#F0D283]'
                        }`}
                      >
                        {stockLowOnly ? '✓ 只睇低庫存' : '只睇低庫存'}
                      </button>
                    <button
                        type="button"
                        onClick={() => setStockLowOnly((prev) => !prev)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition w-full justify-center text-center whitespace-nowrap ${
                          stockLowOnly
                            ? 'bg-red-500/20 border-red-400/50 text-red-200'
                            : 'bg-[#0B1633] border-[#253C73] text-slate-300 hover:border-[#D4AF37]/50 hover:text-[#F0D283]'
                        }`}
                      >
                        {stockLowOnly ? '✓ 只睇低庫存' : '只睇低庫存'}
                      </button>
                    <button
                        type="button"
                        onClick={() => setStockLowOnly((prev) => !prev)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition w-full justify-center text-center whitespace-nowrap ${
                          stockLowOnly
                            ? 'bg-red-500/20 border-red-400/50 text-red-200'
                            : 'bg-[#0B1633] border-[#253C73] text-slate-300 hover:border-[#D4AF37]/50 hover:text-[#F0D283]'
                        }`}
                      >
                        {stockLowOnly ? '✓ 只睇低庫存' : '只睇低庫存'}
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setStocktakeMode((v) => !v)}
                        className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                          stocktakeMode
                            ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                            : 'bg-[#0B1633] border-[#253C73] text-slate-300 hover:border-[#D4AF37]/60'
                        }`}
                      >
                        {stocktakeMode ? '結束盤點' : '盤點模式'}
                      </button>
                    <button
                        type="button"
                        onClick={() => setStockLowOnly((prev) => !prev)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition w-full justify-center text-center whitespace-nowrap ${
                          stockLowOnly
                            ? 'bg-red-500/20 border-red-400/50 text-red-200'
                            : 'bg-[#0B1633] border-[#253C73] text-slate-300 hover:border-[#D4AF37]/50 hover:text-[#F0D283]'
                        }`}
                      >
                        {stockLowOnly ? '✓ 只睇低庫存' : '只睇低庫存'}
                      </button>
                    <button
                        type="button"
                        onClick={() => setStockLowOnly((prev) => !prev)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition w-full justify-center text-center whitespace-nowrap ${
                          stockLowOnly
                            ? 'bg-red-500/20 border-red-400/50 text-red-200'
                            : 'bg-[#0B1633] border-[#253C73] text-slate-300 hover:border-[#D4AF37]/50 hover:text-[#F0D283]'
                        }`}
                      >
                        {stockLowOnly ? '✓ 只睇低庫存' : '只睇低庫存'}
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setStocktakeMode((v) => !v)}
                        className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                          stocktakeMode
                            ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                            : 'bg-[#0B1633] border-[#253C73] text-slate-300 hover:border-[#D4AF37]/60'
                        }`}
                      >
                        {stocktakeMode ? '結束盤點' : '盤點模式'}
                      </button>
                    <button
                        type="button"
                        onClick={() => setStockLowOnly((prev) => !prev)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition w-full justify-center text-center whitespace-nowrap ${
                          stockLowOnly
                            ? 'bg-red-500/20 border-red-400/50 text-red-200'
                            : 'bg-[#0B1633] border-[#253C73] text-slate-300 hover:border-[#D4AF37]/50 hover:text-[#F0D283]'
                        }`}
                      >
                        {stockLowOnly ? '✓ 只睇低庫存' : '只睇低庫存'}
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setStocktakeMode((v) => !v)}
                        className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                          stocktakeMode
                            ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                            : 'bg-[#0B1633] border-[#253C73] text-slate-300 hover:border-[#D4AF37]/60'
                        }`}
                      >
                        {stocktakeMode ? '結束盤點' : '盤點模式'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowArchived((prev) => {
                            const next = !prev;
                            if (next) loadArchivedWines(workspace?.id);
                            return next;
                          });
                        }}
                        className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                          showArchived
                            ? 'bg-red-500/20 border-red-400/50 text-red-200'
                            : 'bg-[#0B1633] border-[#253C73] text-slate-300 hover:border-[#D4AF37]/50 hover:text-[#F0D283]'
                        }`}
                      >
                        {showArchived ? '收起已下架' : '已下架'}
                      </button>
                  </div>
                </div>
                  </div>
                </div>

                <div className="grid grid-cols-12 gap-2 px-3 py-2 bg-[#0A1328] border-b border-[#1E3361] text-[10px] font-semibold text-slate-400">
                  <span className="col-span-5">酒款</span>
                  <span className="col-span-2 text-right">現存</span>
                  <span className="col-span-3 text-center">{stocktakeMode ? '實盤(支)' : '紅線(支)'}</span>
                  <span className="col-span-2 text-right">操作</span>
                </div>

                {wines.length === 0 ? (
                  <p className="text-slate-400 text-center py-8">暫時未有酒款紀錄。</p>
                ) : (
                  <div className="divide-y divide-[#1E3361]/80">
            {(() => {
              const velMap = report?.velocity30d || {};
              const suggestions = wines
                .map((item) => {
                  const s30 = Number(velMap[String(item.id)] || 0);
                  if (s30 <= 0) return null;
                  return { id: item.id, suggested: Math.max(1, Math.ceil((s30 / 30) * 14)) };
                })
                .filter(Boolean);
              if (suggestions.length === 0) return null;
              return (
                <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#070D1E]/70 border-b border-[#1E3361] text-[10px]">
                  <span className="text-slate-300">
                    偵測到 <strong className="text-[#F0D283]">{suggestions.length}</strong> 款酒近 30 日有銷量（按 14 日安全庫存試算）
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setThresholdDrafts((prev) => {
                        const next = { ...prev };
                        for (const s of suggestions) {
                          next[s.id] = String(s.suggested);
                        }
                        return next;
                      });
                      setStatusMessage(`已帶入 ${suggestions.length} 款酒的建議紅線（按「儲存」寫入資料庫）`);
                    }}
                    className="px-2 py-1 rounded-md bg-sky-500/15 border border-sky-400/40 text-sky-300 font-semibold hover:bg-sky-500/25 shrink-0"
                  >
                    一鍵帶入全部建議
                  </button>
                </div>
              );
            })()}
            
                    {(() => {
                      const kw = stockSearch.trim().toLowerCase();
                      const filteredStockWines = wines.filter((w) => {
                        if (stockLowOnly && Number(w.current_stock || 0) > Number(w.reorder_threshold || 0)) {
                          return false;
                        }
                        if (stockCategory !== 'All' && String(w.category || 'Other') !== stockCategory) {
                          return false;
                        }
                        if (kw) {
                          const hay = `${w.wine_name || ''} ${w.supplier_name || ''} ${w.vintage || ''} ${w.notes || ''}`.toLowerCase();
                          if (!hay.includes(kw)) return false;
                        }
                        return true;
                      });

                      if (filteredStockWines.length === 0) {
                        return (
                          <p className="text-slate-400 text-xs text-center py-6">
                            沒有符合篩選條件嘅酒款。
                          </p>
                        );
                      }

                      const stockPerPage = 10;
                      const totalStockPages = Math.max(1, Math.ceil(filteredStockWines.length / stockPerPage));
                      const safeStockPage = Math.min(stockPage, totalStockPages);
                      const stockStartIdx = (safeStockPage - 1) * stockPerPage;
                      const pagedStockWines = filteredStockWines.slice(stockStartIdx, stockStartIdx + stockPerPage);

                      return (
                        <>
                          {pagedStockWines.map((w) => {
                      const stockNum = Number(w.current_stock || 0);
                      const thresholdNum = Number(w.reorder_threshold ?? 0);
                      const isAlert = stockNum <= 0 || stockNum <= thresholdNum;
                      const draftVal = thresholdDrafts[w.id] ?? String(thresholdNum);
                      const isSaving = savingWineId === w.id;
                const sold30d = Number(report?.velocity30d?.[String(w.id)] || 0);
                const suggestedRed = sold30d > 0 ? Math.max(1, Math.ceil((sold30d / 30) * 14)) : null;
                      return (
                        <div key={w.id}>
<div className="grid grid-cols-12 gap-2 items-center px-3 py-2.5 hover:bg-[#142347]/40 transition">
                          <div className="col-span-5 min-w-0">
                            <p className="font-semibold text-slate-100 truncate">{w.wine_name}</p>
                            <p className="text-[10px] text-slate-400 truncate">{w.supplier_name || '未指定供應商'}</p>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingWine((prev) =>
                            prev?.id === w.id
                              ? null
                              : {
                                  id: w.id,
                                  cost_price: w.cost_price != null ? String(w.cost_price) : '',
                                  menu_price: w.menu_price != null ? String(w.menu_price) : '',
                                  reorder_threshold: String(w.reorder_threshold ?? 0),
                                  supplier_id: w.supplier_id ? String(w.supplier_id) : '',
                                  new_supplier_name: '',
                                  vintage: w.vintage != null ? String(w.vintage) : '',
                                  notes: w.notes != null ? String(w.notes) : '',
                                  glasses_per_bottle: String(getWineGpb(w)),
                                  btg_price: w.btg_price != null && Number(w.btg_price) > 0 ? String(w.btg_price) : '',
                                }
                          )
                        }
                        className="mt-1 mr-1.5 inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-medium border border-[#253C73] bg-[#070D1E] text-slate-300 hover:border-[#D4AF37]/60 hover:text-[#F0D283]"
                      >
                        {editingWine?.id === w.id ? '收起編輯' : '編輯 / 下架'}
                      </button>
                      {getOpenedRemainderGlasses(w.current_stock, getWineGpb(w)) > 0 && (
                        <button
                          type="button"
                          disabled={clearingWineId === w.id}
                          onClick={() => handleClearOpenedBottle(w)}
                          title={`清空開瓶報損（${getOpenedRemainderGlasses(w.current_stock, getWineGpb(w))}/${getWineGpb(w)} 杯）`}
                          className="mt-1 mr-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-semibold border border-rose-400/45 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25 disabled:opacity-50"
                        >
                          <svg className="w-2.5 h-2.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M3 6h18" />
                            <path d="M8 6V4h8v2" />
                            <path d="M19 6l-1 14H6L5 6" />
                          </svg>
                          {clearingWineId === w.id ? '報損中' : '清空開瓶'}
                        </button>
                      )}
                      {suggestedRed !== null && (
                        <button
                          type="button"
                          onClick={() => setThresholdDrafts((prev) => ({ ...prev, [w.id]: String(suggestedRed) }))}
                          className={`mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-medium border transition ${
                            Number(draftVal) === suggestedRed
                              ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                              : 'bg-sky-500/10 border-sky-400/35 text-sky-300 hover:bg-sky-500/20'
                          }`}
                          title="按此帶入建議紅線至輸入框"
                        >
                          30日售 {Math.round(sold30d)} · 建議紅線 {suggestedRed}
                        </button>
                      )}
                          </div>
                          <div className="col-span-2 text-right">
                            <span className={`font-bold tabular-nums ${isAlert ? 'text-red-400' : 'text-emerald-300'}`}>
                        {Number.isInteger(stockNum) ? stockNum : stockNum.toFixed(1)}
                      </span>
                      <span className="text-[9px] text-slate-400 ml-0.5">支</span>
                          </div>
                          <div className="col-span-3 flex flex-col items-center justify-center gap-0.5">
                      {stocktakeMode ? (
                        <>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={stocktakeDrafts[w.id] ?? String(stockNum)}
                            onChange={(e) =>
                              setStocktakeDrafts((prev) => ({ ...prev, [w.id]: e.target.value }))
                            }
                            className="w-16 text-center rounded-lg bg-[#070D1E] border border-amber-400/60 px-1.5 py-1 text-xs text-amber-100 focus:outline-none focus:border-amber-300"
                            title="輸入實際盤點支數"
                          />
                          {(() => {
                            const typed = Number(stocktakeDrafts[w.id] ?? stockNum);
                            if (Number.isNaN(typed)) return null;
                            const diff = Number((typed - stockNum).toFixed(1));
                            if (diff === 0) return null;
                            return (
                              <span className={`text-[9px] tabular-nums ${diff < 0 ? 'text-red-300' : 'text-emerald-300'}`}>
                                差額 {diff > 0 ? `+${diff}` : diff}
                              </span>
                            );
                          })()}
                        </>
                      ) : (
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={draftVal}
                          onChange={(e) =>
                            setThresholdDrafts((prev) => ({ ...prev, [w.id]: e.target.value }))
                          }
                          className="w-16 text-center rounded-lg bg-[#070D1E] border border-[#253C73] px-1.5 py-1 text-xs text-slate-100 focus:outline-none focus:border-[#D4AF37]"
                        />
                      )}
                    </div>
                    <div className="col-span-2 text-right">
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => (stocktakeMode ? handleSaveStocktake(w) : handleSaveThreshold(w))}
                        className={`px-2 py-1 rounded-lg border text-[10px] font-semibold disabled:opacity-50 ${
                          stocktakeMode
                            ? 'bg-amber-500/15 border-amber-400/50 text-amber-200 hover:bg-amber-500/25'
                            : 'bg-[#D4AF37]/15 border-[#D4AF37]/40 text-[#F0D283] hover:bg-[#D4AF37]/25'
                        }`}
                      >
                        {isSaving ? '...' : stocktakeMode ? '盤點' : '儲存'}
                      </button>
                    </div>
                        </div>
                    {editingWine?.id === w.id && (
                      <div className="px-3 pb-3 pt-1 bg-[#070D1E]/75 border-t border-[#1E3361]/60 space-y-2">
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[9px] text-slate-400 mb-0.5">成本 (HK$)</label>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={editingWine.cost_price}
                              onChange={(e) => setEditingWine((p) => ({ ...p, cost_price: e.target.value }))}
                              className="w-full rounded-lg bg-[#0B1633] border border-[#253C73] px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-[#D4AF37]"
                            />
                          </div>
                          <div>
                            <label className="block text-[9px] text-slate-400 mb-0.5">售價 (HK$)</label>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={editingWine.menu_price}
                              onChange={(e) => setEditingWine((p) => ({ ...p, menu_price: e.target.value }))}
                              className="w-full rounded-lg bg-[#0B1633] border border-[#253C73] px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-[#D4AF37]"
                            />
                          </div>
                          <div>
                            <label className="block text-[9px] text-slate-400 mb-0.5">紅線 (支)</label>
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={editingWine.reorder_threshold}
                              onChange={(e) => setEditingWine((p) => ({ ...p, reorder_threshold: e.target.value }))}
                              className="w-full rounded-lg bg-[#0B1633] border border-[#253C73] px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-[#D4AF37]"
                            />
                          </div>
                        </div>
                                                <div className="grid grid-cols-3 gap-2">
                          <div className="col-span-2">
                            <label className="block text-[9px] text-slate-400 mb-0.5">轉移供應商</label>
                            <select
                              value={editingWine.supplier_id || ''}
                              onChange={(e) => setEditingWine((p) => ({ ...p, supplier_id: e.target.value }))}
                              className="w-full rounded-lg bg-[#0B1633] border border-[#253C73] px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-[#D4AF37]"
                            >
                              <option value="">保持原供應商</option>
                              <option value="__new__">+ 新增供應商...</option>
                              {suppliersList.map((s) => (
                                <option key={s.id} value={String(s.id)}>
                                  {s.supplier_name}
                                </option>
                              ))}
                            </select>
                            {editingWine.supplier_id === '__new__' && (
                              <input
                                type="text"
                                placeholder="輸入新供應商名稱（儲存後自動建立）"
                                value={editingWine.new_supplier_name || ''}
                                onChange={(e) => setEditingWine((p) => ({ ...p, new_supplier_name: e.target.value }))}
                                className="mt-1.5 w-full rounded-lg bg-[#0B1633] border border-[#D4AF37]/60 px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-[#D4AF37]"
                              />
                            )}
                          </div>
                          <div>
                            <label className="block text-[9px] text-slate-400 mb-0.5">年份 (Vintage)</label>
                            <input
                              type="text"
                              placeholder="NV / 2022"
                              value={editingWine.vintage || ''}
                              onChange={(e) => setEditingWine((p) => ({ ...p, vintage: e.target.value }))}
                              className="w-full rounded-lg bg-[#0B1633] border border-[#253C73] px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-[#D4AF37]"
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[9px] text-slate-400 mb-0.5">每支杯數（1–20 杯）</label>
                            <input
                              type="number"
                              min="1"
                              max="20"
                              step="1"
                              placeholder="5"
                              value={editingWine.glasses_per_bottle ?? '5'}
                              onChange={(e) => setEditingWine((p) => ({ ...p, glasses_per_bottle: e.target.value }))}
                              className="w-full rounded-lg bg-[#0B1633] border border-[#253C73] px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-[#D4AF37]"
                            />
                          </div>
                          <div>
                            <label className="block text-[9px] text-slate-400 mb-0.5">單杯售價 HK$（BTG 選填）</label>
                            <input
                              type="number"
                              min="0"
                              step="1"
                              placeholder="例：95"
                              value={editingWine.btg_price ?? ''}
                              onChange={(e) => setEditingWine((p) => ({ ...p, btg_price: e.target.value }))}
                              className="w-full rounded-lg bg-[#0B1633] border border-[#253C73] px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-[#D4AF37]"
                            />
                          </div>
                        </div>
                        {(() => {
                          const s = getBtgStats(editingWine.cost_price, editingWine.btg_price, editingWine.glasses_per_bottle);
                          if (s.costPerGlass <= 0 && s.gpPercent === null) return null;
                          return (
                            <div className="rounded-lg bg-[#070D1E]/80 border border-sky-400/25 px-2.5 py-1 text-[9px] text-slate-300 flex flex-wrap items-center gap-x-2">
                              <span className="text-sky-300 font-semibold">BTG 試算（{s.gpb} 杯/支）</span>
                              {s.costPerGlass > 0 && <span>每杯成本 HK${s.costPerGlass.toFixed(1)}</span>}
                              {s.profitPerGlass !== null && (
                                <span className={s.gpPercent !== null && s.gpPercent < 65 ? 'text-amber-300 font-semibold' : 'text-emerald-300 font-semibold'}>
                                  單杯毛利 HK${s.profitPerGlass.toFixed(1)} · GP {s.gpPercent}%
                                </span>
                              )}
                            </div>
                          );
                        })()}
                        <div>
                          <label className="block text-[9px] text-slate-400 mb-0.5">備註（例如存放位置 / 快到期）</label>
                          <input
                            type="text"
                            placeholder="例如：酒房 A 櫃上層 / 本週優先推"
                            value={editingWine.notes || ''}
                            onChange={(e) => setEditingWine((p) => ({ ...p, notes: e.target.value }))}
                            className="w-full rounded-lg bg-[#0B1633] border border-[#253C73] px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-[#D4AF37]"
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
<button
                            type="button"
                            disabled={isSaving}
                            onClick={() => handleArchiveWine(w)}
                            className="px-2 py-1 rounded-lg bg-red-500/10 border border-red-400/40 text-red-300 text-[10px] font-semibold hover:bg-red-500/20 disabled:opacity-50"
                          >
                            下架停售
                          </button>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleVintageRoll(w)}
                        className="px-2 py-1 rounded-lg bg-sky-500/10 border border-sky-400/40 text-sky-300 text-[10px] font-semibold hover:bg-sky-500/20 disabled:opacity-50"
                      >
                        換年份
                      </button>
                    </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingWine(null)}
                              className="px-2 py-1 rounded-lg border border-[#253C73] text-slate-300 text-[10px] hover:bg-[#142347]"
                            >
                              取消
                            </button>
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => handleSaveWineEdit(w)}
                              className="px-2.5 py-1 rounded-lg bg-[#D4AF37]/20 border border-[#D4AF37]/50 text-[#F0D283] text-[10px] font-semibold hover:bg-[#D4AF37]/30 disabled:opacity-50"
                            >
                              {isSaving ? '儲存中...' : '儲存修改'}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                      );
                    })}
                          {totalStockPages > 1 && (
                            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 bg-[#0A1328] border-t border-[#1E3361] text-[10px]">
                              <span className="text-slate-400 tabular-nums">
                                第 <strong className="text-[#F0D283]">{safeStockPage}</strong> / {totalStockPages} 頁 · 共 {filteredStockWines.length} 款
                              </span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={safeStockPage <= 1}
                                  onClick={() => {
                                    setStockPage(Math.max(1, safeStockPage - 1));
                                    document.getElementById('stock-panel-scroll')?.scrollTo({ top: 0, behavior: 'smooth' });
                                  }}
                                  className="px-2 py-1 rounded-md border border-[#253C73] bg-[#070D1E] text-slate-200 hover:border-[#D4AF37]/60 disabled:opacity-35 disabled:cursor-not-allowed"
                                >
                                  上一頁
                                </button>
                                {Array.from({ length: totalStockPages }, (_, idx) => idx + 1)
                                  .filter((pg) => pg === 1 || pg === totalStockPages || Math.abs(pg - safeStockPage) <= 1)
                                  .reduce((acc, pg, i, arr) => {
                                    if (i > 0 && pg - arr[i - 1] > 1) acc.push(`sgap-${pg}`);
                                    acc.push(pg);
                                    return acc;
                                  }, [])
                                  .map((item) =>
                                    typeof item === 'string' ? (
                                      <span key={item} className="px-1 text-slate-500">…</span>
                                    ) : (
                                      <button
                                        key={item}
                                        type="button"
                                        onClick={() => {
                                          setStockPage(item);
                                          document.getElementById('stock-panel-scroll')?.scrollTo({ top: 0, behavior: 'smooth' });
                                        }}
                                        className={`min-w-[24px] px-1.5 py-1 rounded-md border font-semibold tabular-nums transition ${
                                          item === safeStockPage
                                            ? 'bg-[#D4AF37] border-[#D4AF37] text-[#070D1E]'
                                            : 'border-[#253C73] bg-[#070D1E] text-slate-300 hover:border-[#D4AF37]/50'
                                        }`}
                                      >
                                        {item}
                                      </button>
                                    )
                                  )}
                                <button
                                  type="button"
                                  disabled={safeStockPage >= totalStockPages}
                                  onClick={() => {
                                    setStockPage(Math.min(totalStockPages, safeStockPage + 1));
                                    document.getElementById('stock-panel-scroll')?.scrollTo({ top: 0, behavior: 'smooth' });
                                  }}
                                  className="px-2 py-1 rounded-md border border-[#253C73] bg-[#070D1E] text-slate-200 hover:border-[#D4AF37]/60 disabled:opacity-35 disabled:cursor-not-allowed"
                                >
                                  下一頁
                                </button>
                              </div>
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>
                )}
              </div>

                            {showArchived && (
                <div className="rounded-xl bg-[#0D1830] border border-[#253C73] p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-200">
                      已下架酒款（重新上架）
                    </p>
                    <button
                      type="button"
                      onClick={() => loadArchivedWines(workspace?.id)}
                      className="text-[10px] text-[#F0D283] hover:underline"
                    >
                      重新整理
                    </button>
                  </div>
                  {loadingArchived ? (
                    <p className="text-[11px] text-slate-400">載入已下架酒款中...</p>
                  ) : archivedWines.length === 0 ? (
                    <p className="text-[11px] text-slate-400">目前沒有已下架嘅酒款。</p>
                  ) : (
                    <div className="divide-y divide-[#1E3361]/70">
                      {archivedWines.map((aw) => (
                        <div key={aw.id} className="py-2 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-100 truncate">
                              {aw.wine_name} {aw.vintage ? `(${aw.vintage})` : ''}
                            </p>
                            <p className="text-[10px] text-slate-400 truncate">
                              {aw.supplier_name || '未指定供應商'} · 現存 {aw.current_stock ?? 0} 支
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={savingWineId === aw.id}
                            onClick={() => handleRelistWine(aw)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-[10px] font-semibold shrink-0 hover:bg-emerald-500/25 disabled:opacity-50"
                          >
                            {savingWineId === aw.id ? '處理中...' : '重新上架'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {alerts.supplierDrafts?.length > 0 && (
                <div className="space-y-2.5 pt-2">
                  <p className="text-xs font-bold text-red-300">補貨警報與 WhatsApp 草稿（可即時加貨湊單）</p>
                  {alerts.supplierDrafts.map((d) => {
                    const live = buildDynamicDraft(d, lang === 'en' ? 'en' : 'zh');
                    const usedIds = new Set(live.items.map((it) => String(it.wine_id)));
                    const candidateWines = wines.filter(
                      (w) => (w.supplier_name || '未指定供應商') === d.supplier_name && !usedIds.has(String(w.id))
                    );
                    const selectedAddId = addWineSelection[d.supplier_name] || candidateWines[0]?.id || '';

                    return (
                      <div key={d.supplier_name} className="rounded-xl bg-[#0D1830] border border-red-500/35 p-3 text-[11px] space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-bold text-slate-100 truncate">{d.supplier_name}</p>
                            <p className="text-[10px] text-slate-400">
                              合計 {live.totalQty} 支{live.estAmount > 0 ? ` (~HK$${Math.round(live.estAmount).toLocaleString()})` : ''} · M.O.Q {live.moqLabel} · {d.credit_terms || '30 Days'}
                            </p>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 border ${
                              live.meetsMoq
                                ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                                : 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                            }`}
                          >
                            {live.meetsMoq ? '已達 MOQ' : '未達 MOQ'}
                          </span>
                        </div>

                                                {!live.meetsMoq && candidateWines.length > 0 && (() => {
                                const velMap = report?.velocity30d || {};
                                const calcGpPct = (w) => {
                                  const cost = Number(w.cost_price || 0);
                                  const price = Number(w.menu_price || 0);
                                  if (price <= 0 || cost <= 0) return 0;
                                  return Math.max(0, ((price - cost) / price) * 100);
                                };
                                const addDraftQty = (cw, qty) => {
                                  setExtraDraftWines((prev) => {
                                    const current = prev[d.supplier_name] || [];
                                    const exists = current.some((ex) => String(ex.wine_id) === String(cw.id));
                                    if (exists) {
                                      return {
                                        ...prev,
                                        [d.supplier_name]: current.map((ex) =>
                                          String(ex.wine_id) === String(cw.id)
                                            ? { ...ex, order_qty: Number(ex.order_qty || 0) + qty }
                                            : ex
                                        ),
                                      };
                                    }
                                    return {
                                      ...prev,
                                      [d.supplier_name]: [
                                        ...current,
                                        {
                                          wine_id: cw.id,
                                          wine_name: cw.wine_name,
                                          vintage: cw.vintage,
                                          current_stock: cw.current_stock,
                                          unit_cost: Number(cw.cost_price || 0),
                                          order_qty: qty,
                                        },
                                      ],
                                    };
                                  });
                                };
                                const smartPicks = [...candidateWines]
                                  .sort((a, b) => {
                                    const scoreA = (Number(velMap[String(a.id)] || 0) * 2) + calcGpPct(a);
                                    const scoreB = (Number(velMap[String(b.id)] || 0) * 2) + calcGpPct(b);
                                    if (scoreB !== scoreA) return scoreB - scoreA;
                                    return Number(a.current_stock || 0) - Number(b.current_stock || 0);
                                  })
                                  .slice(0, 3);

                                return (
                                  <div className="space-y-1.5 bg-amber-500/5 border border-amber-400/30 rounded-lg p-2">
                                    <p className="text-[10px] font-semibold text-amber-300">
                                      MOQ 智能湊單推薦（未達 {live.moqLabel} · 按賣速＋毛利排序）：
                                    </p>
                                    {smartPicks.map((cw) => {
                                      const sold30 = Number(velMap[String(cw.id)] || 0);
                                      const curStock = Number(cw.current_stock || 0);
                                      const gpPct = calcGpPct(cw);
                                      return (
                                        <div key={cw.id} className="flex items-center justify-between gap-2 text-[10px]">
                                          <div className="min-w-0">
                                            <p className="text-slate-100 truncate">{cw.wine_name}</p>
                                            <p className="text-slate-400">
                                              現存 {Number.isInteger(curStock) ? curStock : curStock.toFixed(1)} 支
                                              {sold30 > 0 ? ` · 30日售 ${sold30} 支` : ''}
                                              {gpPct > 0 ? ` · GP ${Math.round(gpPct)}%` : ''}
                                            </p>
                                          </div>
                                          <div className="flex items-center gap-1 shrink-0">
                                            {[1, 3, 6, 12].map((qty) => (
                                              <button
                                                key={qty}
                                                type="button"
                                                onClick={() => addDraftQty(cw, qty)}
                                                className="px-1.5 py-1 rounded bg-[#D4AF37]/15 border border-[#D4AF37]/45 text-[#F0D283] font-semibold hover:bg-[#D4AF37]/25"
                                              >
                                                +{qty}
                                              </button>
                                            ))}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                );
                              })()}

                              <div className="space-y-1.5 bg-[#070D1E]/70 border border-[#1E3361] rounded-lg p-2">
                          <p className="text-[10px] font-semibold text-slate-400">調整落單支數：</p>
                          {live.items.map((it) => {
                            const key = String(it.wine_id);
                            return (
                              <div key={key} className="flex items-center justify-between gap-2 text-[10px]">
                                <div className="min-w-0">
                                  <p className="text-slate-100 truncate">{it.wine_name}</p>
                                  <p className="text-slate-500">
                                    {it.unit_cost > 0 ? `HK$${Math.round(it.unit_cost)}/支` : '未填入貨價'}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRestockOverrides((prev) => ({
                                        ...prev,
                                        [d.supplier_name]: {
                                          ...(prev[d.supplier_name] || {}),
                                          [key]: Math.max(0, Number(it.order_qty || 0) - 1),
                                        },
                                      }))
                                    }
                                    className="w-6 h-6 rounded bg-[#142347] border border-[#2A4682] text-slate-200 font-bold"
                                  >
                                    -
                                  </button>
                                  <span className="w-7 text-center font-bold text-slate-100 tabular-nums">{it.order_qty}</span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRestockOverrides((prev) => ({
                                        ...prev,
                                        [d.supplier_name]: {
                                          ...(prev[d.supplier_name] || {}),
                                          [key]: Number(it.order_qty || 0) + 1,
                                        },
                                      }))
                                    }
                                    className="w-6 h-6 rounded bg-[#142347] border border-[#2A4682] text-slate-200 font-bold"
                                  >
                                    +
                                  </button>
                                </div>
                              </div>
                            );
                          })}

                          {candidateWines.length > 0 && (
                            <div className="flex items-center gap-1.5 pt-1.5 border-t border-[#1E3361]/80">
                              <select
                                value={selectedAddId}
                                onChange={(e) =>
                                  setAddWineSelection((prev) => ({ ...prev, [d.supplier_name]: e.target.value }))
                                }
                                className="flex-1 min-w-0 rounded-lg bg-[#0D1830] border border-[#253C73] px-2 py-1 text-[10px] text-slate-100"
                              >
                                {candidateWines.map((cw) => (
                                  <option key={cw.id} value={cw.id}>
                                    {cw.wine_name} (存:{Math.round(Number(cw.current_stock || 0))}支)
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => {
                                  const chosen = candidateWines.find((cw) => String(cw.id) === String(selectedAddId));
                                  if (!chosen) return;
                                  setExtraDraftWines((prev) => ({
                                    ...prev,
                                    [d.supplier_name]: [
                                      ...(prev[d.supplier_name] || []),
                                      {
                                        wine_id: chosen.id,
                                        wine_name: chosen.wine_name,
                                        vintage: chosen.vintage,
                                        current_stock: chosen.current_stock,
                                        unit_cost: Number(chosen.cost_price || 0),
                                        order_qty: 6,
                                      },
                                    ],
                                  }));
                                }}
                                className="px-2 py-1 rounded-lg bg-sky-600/80 text-white text-[10px] font-semibold shrink-0 hover:bg-sky-500"
                              >
                                + 加貨
                              </button>
                            </div>
                          )}
                        </div>

                        <pre className="whitespace-pre-wrap text-slate-200 font-sans bg-[#070D1E] border border-[#1E3361] rounded-lg p-2.5 leading-relaxed">
                          {live.draftText}
                        </pre>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(live.draftText);
                              setStatusMessage(`已複製 ${d.supplier_name} 落貨草稿`);
                              if (typeof showSavedToast === 'function') showSavedToast('已複製草稿');
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-[#D4AF37] text-[#070D1E] font-semibold hover:bg-[#F0D283] transition"
                          >
                            {t.copyDraft}
                          </button>

                          {live.waUrl && (
                            <a
                              href={live.waUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600/90 text-white font-semibold hover:bg-emerald-500 transition"
                            >
                              開 WhatsApp 落貨 →
                            </a>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              setEditingSupplier({
                                supplier_id: d.supplier_id || null,
                                supplier_name: d.supplier_name,
                                contact_whatsapp: d.contact_whatsapp || '',
                                credit_terms: d.credit_terms || '30 Days',
                                moq_type: d.moq_type === 'amount' ? 'amount' : 'bottles',
                                moq_value: String(d.moq_value ?? d.moq ?? 6),
                              })
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-[#142347] border border-[#2A4682] text-slate-200 font-semibold hover:text-white transition"
                          >
                            編輯供應商 / MOQ
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
        {activePanel === 'invoices' && (
          <div id="invoices-panel-scroll" className="fixed inset-0 z-30 bg-[#070D1E] overflow-y-auto px-4 pt-5 pb-28">
            <div className="max-w-lg mx-auto space-y-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-bold text-base text-[#F0D283]">發票入貨紀錄</h2>
                  <p className="text-[11px] text-slate-400">{workspace?.name || 'Somm Jr.'}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setActivePanel('home')}
                  className="px-3 py-1.5 rounded-lg bg-[#D4AF37] text-[#070D1E] font-bold text-[11px] hover:bg-[#F0D283] transition shrink-0"
                >
                  + 影新發票
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="rounded-xl bg-[#0D1830] border border-[#1E3361] p-2.5">
                  <p className="text-[10px] text-slate-400">已存發票</p>
                  <p className="text-base font-bold text-slate-100 mt-0.5">{invoices.length}</p>
                </div>
                <div className="rounded-xl bg-[#0D1830] border border-[#D4AF37]/30 p-2.5">
                  <p className="text-[10px] text-slate-400">總入貨支數</p>
                  <p className="text-base font-bold text-[#F0D283] mt-0.5">
                    {invoices.reduce((sum, inv) => sum + Number(inv.total_bottles || 0), 0).toLocaleString()}
                  </p>
                </div>
              </div>

                            {(() => {
                const allCreep = Array.isArray(alerts?.priceCreepAlerts) ? alerts.priceCreepAlerts : [];
                const filteredCreep = allCreep.filter((c) => Number(c.diff_pct || 0) >= creepMinPct);
                const totalExtra = filteredCreep.reduce((sum, c) => sum + Number(c.extra_cost_on_latest || 0), 0);

                if (allCreep.length === 0) {
                  return (
                    <div
                      id="price-creep-radar"
                      className="flex items-center justify-between gap-2 rounded-xl bg-emerald-500/5 border border-emerald-400/25 px-3 py-2 text-[10px]"
                    >
                      <span className="font-semibold text-emerald-300 shrink-0">發票加價雷達</span>
                      <span className="text-slate-400 text-right">暫無暗中加價（同款酒需有 2 張以上含單價發票自動比對）</span>
                    </div>
                  );
                }

                return (
                  <div
                    id="price-creep-radar"
                    className="rounded-2xl bg-[#1A1320]/90 border border-rose-400/40 overflow-hidden"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-rose-500/10 border-b border-rose-400/25">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/45 text-[10px] font-bold text-rose-200">
                          加價雷達
                        </span>
                        <span className="text-[11px] font-semibold text-slate-100">
                          {filteredCreep.length} 款加價
                        </span>
                        {totalExtra > 0 && (
                          <span className="text-[10px] font-bold text-rose-300 tabular-nums">
                            · 本批多付 +HK${Math.round(totalExtra).toLocaleString()}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {[
                          { label: '全部', val: 0.5 },
                          { label: '≥5%', val: 5 },
                          { label: '≥10%', val: 10 },
                        ].map((opt) => (
                          <button
                            key={opt.val}
                            type="button"
                            onClick={() => setCreepMinPct(opt.val)}
                            className={`px-1.5 py-0.5 rounded text-[9px] font-semibold border transition ${
                              creepMinPct === opt.val
                                ? 'bg-rose-500/30 border-rose-300/70 text-rose-100'
                                : 'bg-[#070D1E]/70 border-[#253C73] text-slate-300 hover:border-rose-400/50'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setShowPriceCreepDetail((prev) => !prev)}
                          className="ml-0.5 px-1.5 py-0.5 rounded text-[9px] font-semibold bg-[#070D1E]/70 border border-[#253C73] text-slate-300 hover:text-white"
                        >
                          {showPriceCreepDetail ? '收起' : '展開'}
                        </button>
                      </div>
                    </div>

                    {showPriceCreepDetail && (
                      <div className="divide-y divide-rose-400/15">
                        {filteredCreep.length === 0 ? (
                          <p className="px-3 py-3 text-[10px] text-slate-400 text-center">
                            目前篩選門檻（≥{creepMinPct}%）下無加價酒款。
                          </p>
                        ) : (
                          filteredCreep.map((item) => {
                            const matchedWine = wines.find((w) => String(w.id) === String(item.wine_id));
                            const menuPrice = Number(matchedWine?.menu_price || 0);
                            const oldCost = Number(item.old_unit_cost || 0);
                            const newCost = Number(item.new_unit_cost || 0);
                            const diffAmt = Number(item.diff_amount || 0);
                            const diffPct = Number(item.diff_pct || 0);
                            const extraLatest = Number(item.extra_cost_on_latest || 0);
                            const oldGp = menuPrice > 0 && oldCost > 0 ? Math.round(((menuPrice - oldCost) / menuPrice) * 100) : null;
                            const newGp = menuPrice > 0 && newCost > 0 ? Math.round(((menuPrice - newCost) / menuPrice) * 100) : null;
                            const sevClass =
                              item.severity === 'HIGH_CREEP'
                                ? 'bg-rose-500/25 border-rose-400/60 text-rose-200'
                                : item.severity === 'MED_CREEP'
                                  ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                                  : 'bg-yellow-500/15 border-yellow-400/40 text-yellow-200';
                            return (
                              <div key={`${item.wine_id}-${item.latest_invoice_id}`} className="px-3 py-2 text-[10px] space-y-1">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="font-semibold text-slate-100 truncate">
                                      {item.wine_name} {item.vintage ? `(${item.vintage})` : ''}
                                    </p>
                                    <p className="text-slate-400 truncate">
                                      {item.latest_supplier_name} · {item.latest_invoice_number ? `#${item.latest_invoice_number}` : '無號碼'} · {item.latest_invoice_date || '-'}
                                    </p>
                                  </div>
                                  <span className={`shrink-0 px-1.5 py-0.5 rounded border font-bold tabular-nums ${sevClass}`}>
                                    +{diffPct.toFixed(1)}%
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px]">
                                  <span className="text-slate-200 tabular-nums">
                                    HK${oldCost.toLocaleString()} → <strong className="text-rose-300">HK${newCost.toLocaleString()}</strong>
                                    <span className="text-rose-300/90">（+HK${diffAmt.toLocaleString()}/支）</span>
                                  </span>
                                  {extraLatest > 0 && (
                                    <span className="text-amber-300 tabular-nums">
                                      {Number(item.latest_bottle_qty || 0)} 支多付 HK${Math.round(extraLatest).toLocaleString()}
                                    </span>
                                  )}
                                  {oldGp !== null && newGp !== null && (
                                    <span className={newGp < oldGp ? 'text-rose-300 font-semibold' : 'text-slate-400'}>
                                      GP {oldGp}% → {newGp}%{newGp < 60 ? '（建議檢討售價）' : ''}
                                    </span>
                                  )}
                                </div>
                                {item.supplier_changed && (
                                  <p className="text-[9px] text-sky-300">
                                    已轉供應商：{item.prev_supplier_name} → {item.latest_supplier_name}
                                  </p>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="rounded-2xl bg-[#0D1830]/95 border border-[#1E3361] overflow-hidden">
                <div className="grid grid-cols-12 gap-2 px-3 py-2 bg-[#0A1328] border-b border-[#1E3361] text-[10px] font-semibold text-slate-400">
                  <span className="col-span-5">供應商 / 發票號碼</span>
                  <span className="col-span-3">日期</span>
                  <span className="col-span-2 text-right">數量</span>
                  <span className="col-span-2 text-right">單據</span>
                </div>

                {invoices.length === 0 ? (
                  <p className="text-slate-400 text-center py-8">暫時未有發票紀錄，撳右上「+ 影新發票」開始入貨。</p>
                ) : (
                  <div className="divide-y divide-[#1E3361]/80">
            {(() => {
              const velMap = report?.velocity30d || {};
              const suggestions = wines
                .map((item) => {
                  const s30 = Number(velMap[String(item.id)] || 0);
                  if (s30 <= 0) return null;
                  return { id: item.id, suggested: Math.max(1, Math.ceil((s30 / 30) * 14)) };
                })
                .filter(Boolean);
              if (suggestions.length === 0) return null;
              return (
                <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#070D1E]/70 border-b border-[#1E3361] text-[10px]">
                  <span className="text-slate-300">
                    偵測到 <strong className="text-[#F0D283]">{suggestions.length}</strong> 款酒近 30 日有銷量（按 14 日安全庫存試算）
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setThresholdDrafts((prev) => {
                        const next = { ...prev };
                        for (const s of suggestions) {
                          next[s.id] = String(s.suggested);
                        }
                        return next;
                      });
                      setStatusMessage(`已帶入 ${suggestions.length} 款酒的建議紅線（按「儲存」寫入資料庫）`);
                    }}
                    className="px-2 py-1 rounded-md bg-sky-500/15 border border-sky-400/40 text-sky-300 font-semibold hover:bg-sky-500/25 shrink-0"
                  >
                    一鍵帶入全部建議
                  </button>
                </div>
              );
            })()}
            
                    {(() => {
                      const invPerPage = 10;
                      const totalInvPages = Math.max(1, Math.ceil(invoices.length / invPerPage));
                      const safeInvPage = Math.min(invoicePage, totalInvPages);
                      const invStartIdx = (safeInvPage - 1) * invPerPage;
                      const pagedInvoices = invoices.slice(invStartIdx, invStartIdx + invPerPage);

                      return (
                        <>
                          {pagedInvoices.map((inv) => {
                      const invDate = inv.invoice_date ? String(inv.invoice_date).slice(0, 10) : '-';
                      const dueDate = inv.due_date ? String(inv.due_date).slice(0, 10) : null;
                      const invCreepItems = (Array.isArray(alerts?.priceCreepAlerts) ? alerts.priceCreepAlerts : []).filter(
                        (c) => String(c.latest_invoice_id) === String(inv.id)
                      );
                      return (
                        <div key={inv.id} className="grid grid-cols-12 gap-2 items-center px-3 py-2.5 hover:bg-[#142347]/40 transition">
                          <div className="col-span-5 min-w-0">
                            <p className="font-semibold text-slate-100 truncate">
                              {inv.supplier_name || '未指定供應商'}
                            </p>
                            <p className="text-[10px] text-slate-400 truncate">
                              {inv.invoice_number ? `#${inv.invoice_number}` : '無號碼'}
                              {dueDate ? ` · 到期 ${dueDate.slice(5)}` : ''}
                            </p>
                            {invCreepItems.length > 0 && (
                              <span
                                title={invCreepItems.map((c) => `${c.wine_name} +${Number(c.diff_pct || 0).toFixed(1)}%`).join('、')}
                                className="inline-flex items-center gap-0.5 mt-0.5 px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-400/40 text-[9px] font-semibold text-rose-300"
                              >
                                加價 ▲ {invCreepItems.length}款
                              </span>
                            )}
                          </div>
                          <div className="col-span-3 text-[11px] text-slate-300 tabular-nums">
                            {invDate}
                          </div>
                          <div className="col-span-2 text-right">
                            <p className="text-[11px] font-bold text-[#F0D283]">{Number(inv.total_bottles || 0)} 支</p>
                            <p className="text-[9px] text-slate-400">{Number(inv.item_count || 0)} 款</p>
                            {inv.is_stocked ? (
                              <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/35 text-[9px] font-semibold text-emerald-300">
                                已入庫
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={receivingInvoiceId === inv.id}
                                onClick={() => handleReceiveInvoice(inv)}
                                className="mt-0.5 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-[9px] font-semibold text-amber-200 hover:bg-amber-500/30 disabled:opacity-50"
                              >
                                {receivingInvoiceId === inv.id ? '入庫中...' : '一鍵入庫'}
                              </button>
                            )}
                          </div>
                          <div className="col-span-2 text-right">
                            {inv.receipt_image_url ? (
                              <button
                                type="button"
                                onClick={() => setPreviewReceiptUrl(inv.receipt_image_url)}
                                title="預覽已上載發票"
                                className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#F0D283] hover:bg-[#D4AF37]/25 transition"
                              >
                                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                                  <polyline points="14 2 14 8 20 8" />
                                  <circle cx="11.5" cy="14.5" r="2.2" />
                                  <path d="M13.2 16.2 15 18" />
                                </svg>
                              </button>
                            ) : (
                              <label
                                title="補上載單據（圖片 / PDF）"
                                className={`inline-flex items-center justify-center gap-0.5 px-1.5 h-8 rounded-lg border text-[10px] font-semibold transition cursor-pointer ${
                                  uploadingReceiptInvoiceId === inv.id
                                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-200 opacity-70 pointer-events-none'
                                    : 'bg-[#070D1E] border-[#253C73] text-slate-300 hover:border-[#D4AF37]/60 hover:text-[#F0D283]'
                                }`}
                              >
                                <input
                                  type="file"
                                  accept="image/*,application/pdf"
                                  className="hidden"
                                  disabled={uploadingReceiptInvoiceId === inv.id}
                                  onChange={(e) => handleSupplementReceipt(inv, e)}
                                />
                                <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                                  <polyline points="17 8 12 3 7 8" />
                                  <line x1="12" y1="3" x2="12" y2="15" />
                                </svg>
                                <span>{uploadingReceiptInvoiceId === inv.id ? '上傳中' : '補單'}</span>
                              </label>
                            )}
                          </div>
                        </div>
                      );
                    })}
                          {totalInvPages > 1 && (
                            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 bg-[#0A1328] border-t border-[#1E3361] text-[10px]">
                              <span className="text-slate-400 tabular-nums">
                                第 <strong className="text-[#F0D283]">{safeInvPage}</strong> / {totalInvPages} 頁 · 共 {invoices.length} 張
                              </span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={safeInvPage <= 1}
                                  onClick={() => {
                                    setInvoicePage(Math.max(1, safeInvPage - 1));
                                    document.getElementById('invoices-panel-scroll')?.scrollTo({ top: 0, behavior: 'smooth' });
                                  }}
                                  className="px-2 py-1 rounded-md border border-[#253C73] bg-[#070D1E] text-slate-200 hover:border-[#D4AF37]/60 disabled:opacity-35 disabled:cursor-not-allowed"
                                >
                                  上一頁
                                </button>
                                {Array.from({ length: totalInvPages }, (_, idx) => idx + 1)
                                  .filter((pg) => pg === 1 || pg === totalInvPages || Math.abs(pg - safeInvPage) <= 1)
                                  .reduce((acc, pg, i, arr) => {
                                    if (i > 0 && pg - arr[i - 1] > 1) acc.push(`igap-${pg}`);
                                    acc.push(pg);
                                    return acc;
                                  }, [])
                                  .map((item) =>
                                    typeof item === 'string' ? (
                                      <span key={item} className="px-1 text-slate-500">…</span>
                                    ) : (
                                      <button
                                        key={item}
                                        type="button"
                                        onClick={() => {
                                          setInvoicePage(item);
                                          document.getElementById('invoices-panel-scroll')?.scrollTo({ top: 0, behavior: 'smooth' });
                                        }}
                                        className={`min-w-[24px] px-1.5 py-1 rounded-md border font-semibold tabular-nums transition ${
                                          item === safeInvPage
                                            ? 'bg-[#D4AF37] border-[#D4AF37] text-[#070D1E]'
                                            : 'border-[#253C73] bg-[#070D1E] text-slate-300 hover:border-[#D4AF37]/50'
                                        }`}
                                      >
                                        {item}
                                      </button>
                                    )
                                  )}
                                <button
                                  type="button"
                                  disabled={safeInvPage >= totalInvPages}
                                  onClick={() => {
                                    setInvoicePage(Math.min(totalInvPages, safeInvPage + 1));
                                    document.getElementById('invoices-panel-scroll')?.scrollTo({ top: 0, behavior: 'smooth' });
                                  }}
                                  className="px-2 py-1 rounded-md border border-[#253C73] bg-[#070D1E] text-slate-200 hover:border-[#D4AF37]/60 disabled:opacity-35 disabled:cursor-not-allowed"
                                >
                                  下一頁
                                </button>
                              </div>
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>
                )}
              </div>
                          {previewReceiptUrl && (
                <div
                  className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
                  onClick={() => setPreviewReceiptUrl('')}
                >
                  <div
                    className="w-full max-w-md rounded-2xl bg-[#0D1830] border border-[#D4AF37]/40 p-3 space-y-2.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold text-[#F0D283]">已上載單據預覽</p>
                      <div className="flex items-center gap-2">
                        <a
                          href={previewReceiptUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[10px] text-slate-300 underline hover:text-[#F0D283]"
                        >
                          新分頁開啟
                        </a>
                        <button
                          type="button"
                          onClick={() => setPreviewReceiptUrl('')}
                          className="px-2 py-1 rounded-lg bg-[#142347] text-[10px] text-slate-200 hover:text-white"
                        >
                          關閉
                        </button>
                      </div>
                    </div>
                    <div className="max-h-[70vh] overflow-auto rounded-xl bg-[#070D1E] p-1">
                      {previewReceiptUrl.toLowerCase().includes('.pdf') ? (
                        <iframe src={previewReceiptUrl} className="w-full h-[65vh] rounded-lg" title="Invoice PDF" />
                      ) : (
                        <img src={previewReceiptUrl} alt="Uploaded invoice" className="w-full h-auto rounded-lg object-contain" />
                      )}
                    </div>
                  </div>
                </div>
              )}
</div>
          </div>
        )}
        {activePanel === 'report' && (
          <section className="fixed inset-0 z-30 bg-[#070D1E] overflow-y-auto px-4 pt-5 pb-28">
            <div className="max-w-lg mx-auto space-y-3.5 text-xs mb-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-bold text-base text-[#F0D283]">每月利潤圖表</h2>
                  <p className="text-[11px] text-slate-400">{workspace?.restaurant_name || workspace?.name || 'Somm Jr.'}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setActivePanel('home')}
                  className="px-3 py-1.5 rounded-lg bg-[#142347] border border-[#2A4682] text-slate-200 font-semibold text-[11px] hover:text-white transition shrink-0"
                >
                  返回主頁
                </button>
              </div>

              <div className="rounded-2xl bg-[#0D1830]/95 border border-[#1E3361] p-3.5 space-y-3">
                {(() => {
                  const monthlyList = Array.isArray(report?.monthly) ? report.monthly : [];
                  if (monthlyList.length === 0) {
                    return (
                      <p className="text-slate-400 text-center py-6 text-[11px]">
                        暫時未有每月銷量紀錄（記銷量後會自動畫出每月利潤柱狀圖）。
                      </p>
                    );
                  }
                  const activeMonth = selectedProfitMonth !== 'all' && monthlyList.some((m) => m.month === selectedProfitMonth)
                    ? selectedProfitMonth
                    : 'all';
                  const filteredList = activeMonth === 'all'
                    ? monthlyList
                    : monthlyList.filter((m) => m.month === activeMonth);

                  const maxProfit = Math.max(
                    1,
                    ...monthlyList.map((m) => Math.max(0, Number(m.profit || 0)))
                  );

                  const sumBottles = filteredList.reduce((acc, m) => acc + Number(m.bottlesSold || 0), 0);
                  const sumRev = filteredList.reduce((acc, m) => acc + Number(m.revenue || 0), 0);
                  const sumProf = filteredList.reduce((acc, m) => acc + Number(m.profit || 0), 0);
                  const sumMargin = sumRev > 0 ? ((sumProf / sumRev) * 100).toFixed(1) : '0.0';

                  return (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-300">選擇月份</span>
                        <select
                          value={activeMonth}
                          onChange={(e) => setSelectedProfitMonth(e.target.value)}
                          className="rounded-lg bg-[#070D1E] border border-[#253C73] px-2.5 py-1 text-[11px] text-slate-100 focus:outline-none focus:border-[#D4AF37]"
                        >
                          <option value="all">全部月份 ({monthlyList.length})</option>
                          {monthlyList.map((m) => (
                            <option key={`opt-${m.month}`} value={m.month}>
                              {m.month}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-xl bg-[#070D1E]/70 border border-[#1E3361] p-2">
                          <p className="text-[9px] text-slate-400">售出支數</p>
                          <p className="text-sm font-bold text-slate-100 tabular-nums">{Math.round(sumBottles)}</p>
                        </div>
                        <div className="rounded-xl bg-[#070D1E]/70 border border-[#1E3361] p-2">
                          <p className="text-[9px] text-slate-400">營業額</p>
                          <p className="text-sm font-bold text-slate-100 tabular-nums">${Math.round(sumRev).toLocaleString()}</p>
                        </div>
                        <div className="rounded-xl bg-[#070D1E]/70 border border-emerald-500/30 p-2">
                          <p className="text-[9px] text-emerald-300">毛利 ({sumMargin}%)</p>
                          <p className="text-sm font-bold text-emerald-300 tabular-nums">${Math.round(sumProf).toLocaleString()}</p>
                        </div>
                      </div>

                      <div className="space-y-3 pt-1">
                        <div className="flex items-center justify-between text-[10px] text-slate-400">
                          <div className="flex items-center gap-3">
                            <span className="inline-flex items-center gap-1">
                              <span className="w-2.5 h-2 rounded-sm bg-sky-500/35 border border-sky-400/50" />
                              營業額
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <span className="w-2.5 h-2 rounded-sm bg-gradient-to-r from-[#B88F28] to-[#F0D283]" />
                              毛利
                            </span>
                          </div>
                          <span>按月份條篩選</span>
                        </div>

                        <div className="space-y-2.5">
                          {(() => {
                            const maxScale = Math.max(
                              1,
                              ...monthlyList.map((item) => Math.max(0, Number(item.revenue || 0), Number(item.profit || 0)))
                            );
                            return monthlyList.map((m) => {
                              const revNum = Math.max(0, Number(m.revenue || 0));
                              const profNum = Number(m.profit || 0);
                              const marginPct = revNum > 0 ? ((profNum / revNum) * 100).toFixed(1) : '0.0';
                              const revWidth = revNum > 0 ? Math.max(6, Math.round((revNum / maxScale) * 100)) : 0;
                              const profWidth = profNum > 0 ? Math.max(4, Math.round((profNum / maxScale) * 100)) : 0;
                              const isSelected = activeMonth === 'all' || activeMonth === m.month;

                              return (
                                <button
                                  type="button"
                                  key={m.month}
                                  onClick={() => setSelectedProfitMonth(activeMonth === m.month ? 'all' : m.month)}
                                  className={`w-full text-left rounded-xl p-2.5 border transition ${
                                    activeMonth === m.month
                                      ? 'bg-[#142347]/80 border-emerald-400/60'
                                      : 'bg-[#070D1E]/75 border-[#1E3361] hover:border-[#2A4682]'
                                  } ${isSelected ? 'opacity-100' : 'opacity-40'}`}
                                >
                                  <div className="flex items-center justify-between gap-2 text-[11px] mb-1.5">
                                    <span className="font-bold text-slate-100">
                                      {m.month}
                                      <span className="ml-1.5 text-[10px] font-normal text-slate-400">
                                        售 {Math.round(Number(m.bottlesSold || 0))} 支
                                      </span>
                                    </span>
                                    <span className="tabular-nums font-semibold text-emerald-300">
                                      利 HK${Math.round(profNum).toLocaleString()}
                                      <span className="ml-1 text-[10px] text-slate-400">({marginPct}%)</span>
                                    </span>
                                  </div>

                                  <div className="relative h-5 w-full rounded-md bg-[#0D1830] border border-[#1E3361]/80 overflow-hidden">
                                    {/* 營業額底條 */}
                                    <div
                                      className="absolute inset-y-0 left-0 bg-sky-500/30 border-r border-sky-400/40 transition-all duration-300"
                                      style={{ width: `${revWidth}%` }}
                                    />
                                    {/* 毛利前景條 */}
                                    <div
                                      className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                                        profNum < 0
                                          ? 'bg-red-500/80'
                                          : activeMonth === m.month
                                            ? 'bg-gradient-to-r from-emerald-600 to-emerald-300'
                                            : 'bg-gradient-to-r from-[#B88F28] to-[#F0D283]'
                                      }`}
                                      style={{ width: `${profWidth}%` }}
                                    />
                                    <span className="relative z-10 flex items-center justify-end h-full px-2 text-[10px] font-semibold text-slate-100/90 tabular-nums">
                                      營 HK${Math.round(revNum).toLocaleString()}
                                    </span>
                                  </div>
                                </button>
                              );
                            });
                          })()}
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-bold text-sm text-[#F0D283]">{t.reportTitle}</p>
                <p className="text-[11px] text-slate-400">{workspace?.name || 'Somm Jr.'}</p>
              </div>
              <button
                type="button"
                disabled={activeReport.items.length === 0}
                onClick={() => {
                  const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
                  const headers = ['酒款名稱', '供應商', '賣出支數', '入貨價 (HK$)', '售價 (HK$)', '總毛利 (HK$)', '毛利率 (%)', '狀態'];
                  const rows = activeReport.items.map((r) => {
                    const hasPrice = Number(r.menu_price || 0) > 0;
                    return [
                      escapeCsv(r.wine_name),
                      escapeCsv(r.supplier_name || '未指定供應商'),
                      escapeCsv(r.sold_bottles ?? 0),
                      escapeCsv(Number(r.cost_price || 0).toFixed(2)),
                      escapeCsv(hasPrice ? Number(r.menu_price).toFixed(2) : ''),
                      escapeCsv(hasPrice ? Number(r.total_gross_profit || 0).toFixed(2) : ''),
                      escapeCsv(hasPrice ? (r.gp_percent ?? '') : ''),
                      escapeCsv(hasPrice ? '正常' : '未設售價'),
                    ].join(',');
                  });
                  const summaryRow = [
                    escapeCsv('合計 Total（只計已設售價）'),
                    escapeCsv(''),
                    escapeCsv(activeReport.summary.totalSoldBottles || 0),
                    escapeCsv(''),
                    escapeCsv(''),
                    escapeCsv(Number(activeReport.summary.totalGrossProfit || 0).toFixed(2)),
                    escapeCsv(''),
                    escapeCsv(''),
                  ].join(',');
                  const csvContent = '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows, summaryRow].join('\r\n');
                  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement('a');
                  const safeName = (workspace?.name || 'somm-jr').replace(/[^a-zA-Z0-9\u4e00-\u9fff_-]/g, '_');
                  const dateStr = new Date().toISOString().slice(0, 10);
                  link.href = url;
                  link.download = `${safeName}_profit_report_${dateStr}.csv`;
                  document.body.appendChild(link);
                  link.click();
                  document.body.removeChild(link);
                  URL.revokeObjectURL(url);
                  setStatusMessage('已匯出利潤報表 CSV');
                }}
                className="px-3 py-1.5 rounded-lg bg-[#D4AF37] text-[#070D1E] font-bold text-[11px] hover:bg-[#F0D283] disabled:opacity-40 disabled:cursor-not-allowed transition shrink-0"
              >
                匯出 CSV
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-[#070D1E]/85 border border-[#1E3361] p-2.5">
                <p className="text-[10px] text-slate-400">總賣出支數</p>
                <p className="text-sm font-bold text-slate-100 mt-0.5">{Number(activeReport.summary.totalSoldBottles || 0).toLocaleString()}</p>
              </div>
              <div className="rounded-xl bg-[#070D1E]/85 border border-[#D4AF37]/30 p-2.5">
                <p className="text-[10px] text-slate-400">總毛利 (HK$)</p>
                <p className="text-sm font-bold text-[#F0D283] mt-0.5">${Number(activeReport.summary.totalGrossProfit || 0).toLocaleString()}</p>
              </div>
              <div className="rounded-xl bg-[#070D1E]/85 border border-red-500/30 p-2.5">
                <p className="text-[10px] text-slate-400">紅線警報</p>
                <p className="text-sm font-bold text-red-400 mt-0.5">{Number(activeReport.summary.redAlertCount || 0)}</p>
              </div>
            </div>

                        {(() => {
              const ds = report?.deadStock;
              if (!ds || !Array.isArray(ds.items)) return null;

              const formatQty = (v) => {
                const n = Number(v || 0);
                return Number.isInteger(n) ? String(n) : n.toFixed(1);
              };

              const soldInWindow = (it) =>
                deadStockDays >= 90
                  ? Number(it.sold_90d || 0)
                  : deadStockDays >= 60
                    ? Number(it.sold_60d || 0)
                    : Number(it.sold_30d || 0);

              const classifyItem = (it) => {
                if (soldInWindow(it) > 0) return 'moving';
                const dSale = it.days_since_sale;
                const dRestock = it.days_since_restock;
                const hasOldSale = dSale !== null && dSale !== undefined && Number(dSale) >= deadStockDays;
                const hasOldRestockNoSale =
                  (dSale === null || dSale === undefined) &&
                  dRestock !== null &&
                  dRestock !== undefined &&
                  Number(dRestock) >= deadStockDays;
                return hasOldSale || hasOldRestockNoSale ? 'stale' : 'watch';
              };

              const enriched = ds.items
                .map((it) => ({ ...it, bucket: classifyItem(it) }))
                .filter((it) => it.bucket !== 'moving');

              const staleItems = enriched
                .filter((it) => it.bucket === 'stale')
                .sort((a, b) => Number(b.locked_value || 0) - Number(a.locked_value || 0));
              const watchItems = enriched
                .filter((it) => it.bucket === 'watch')
                .sort((a, b) => Number(b.locked_value || 0) - Number(a.locked_value || 0));
              const allZeroItems = [...staleItems, ...watchItems];

              const staleValue = staleItems.reduce((sum, it) => sum + Number(it.locked_value || 0), 0);
              const staleBottles = staleItems.reduce((sum, it) => sum + Number(it.current_stock || 0), 0);
              const watchValue = watchItems.reduce((sum, it) => sum + Number(it.locked_value || 0), 0);
              const watchBottles = watchItems.reduce((sum, it) => sum + Number(it.current_stock || 0), 0);
              const totalInvCost = Number(ds.totalInventoryCost || 0);
              const staleSharePct = totalInvCost > 0 ? (staleValue / totalInvCost) * 100 : 0;
              const missingCostCount = allZeroItems.filter((it) => it.missing_cost).length;

              const displayItems = deadStockScope === 'stale' ? staleItems : allZeroItems;
              const hasStale = staleItems.length > 0;

              return (
                <div
                  id="dead-stock-radar"
                  className={`rounded-2xl border overflow-hidden ${
                    hasStale
                      ? 'bg-[#1B1320]/90 border-rose-400/35'
                      : allZeroItems.length > 0
                        ? 'bg-[#181726]/90 border-amber-400/30'
                        : 'bg-emerald-500/5 border-emerald-400/25'
                  }`}
                >
                  <div
                    className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b ${
                      hasStale
                        ? 'bg-rose-500/10 border-rose-400/25'
                        : allZeroItems.length > 0
                          ? 'bg-amber-500/10 border-amber-400/20'
                          : 'bg-emerald-500/10 border-emerald-400/20'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-bold ${
                          hasStale
                            ? 'bg-rose-500/20 border-rose-400/45 text-rose-200'
                            : allZeroItems.length > 0
                              ? 'bg-amber-500/20 border-amber-400/45 text-amber-200'
                              : 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                        }`}
                      >
                        滯銷／死貨雷達
                      </span>
                      <span className="text-[11px] font-semibold text-slate-100">
                        {hasStale
                          ? `${staleItems.length} 款確認滯銷`
                          : allZeroItems.length > 0
                            ? `${watchItems.length} 款零銷量觀察中`
                            : '全部庫存均有郁動'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {[30, 60, 90].map((days) => (
                        <button
                          key={days}
                          type="button"
                          onClick={() => setDeadStockDays(days)}
                          className={`px-1.5 py-0.5 rounded text-[9px] font-semibold border transition ${
                            deadStockDays === days
                              ? 'bg-[#D4AF37]/25 border-[#D4AF37]/70 text-[#F0D283]'
                              : 'bg-[#070D1E]/70 border-[#253C73] text-slate-300 hover:border-[#D4AF37]/40'
                          }`}
                        >
                          {days}日
                        </button>
                      ))}
                      {allZeroItems.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowDeadStockDetail((prev) => !prev)}
                          className="ml-0.5 px-1.5 py-0.5 rounded text-[9px] font-semibold bg-[#070D1E]/70 border border-[#253C73] text-slate-300 hover:text-white"
                        >
                          {showDeadStockDetail ? '收起' : '展開'}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 p-2.5 text-center border-b border-white/5">
                    <div className="rounded-lg bg-[#070D1E]/70 border border-rose-500/25 px-1.5 py-1.5">
                      <p className="text-[9px] text-slate-400">確認死貨 ({deadStockDays}日)</p>
                      <p className="text-xs font-bold text-rose-300 tabular-nums mt-0.5">
                        HK${Math.round(staleValue).toLocaleString()}
                      </p>
                      <p className="text-[9px] text-slate-500 tabular-nums">
                        {staleItems.length} 款 · {formatQty(staleBottles)} 支
                      </p>
                    </div>
                    <div className="rounded-lg bg-[#070D1E]/70 border border-amber-500/25 px-1.5 py-1.5">
                      <p className="text-[9px] text-slate-400">零銷量觀察中</p>
                      <p className="text-xs font-bold text-amber-200 tabular-nums mt-0.5">
                        HK${Math.round(watchValue).toLocaleString()}
                      </p>
                      <p className="text-[9px] text-slate-500 tabular-nums">
                        {watchItems.length} 款 · {formatQty(watchBottles)} 支
                      </p>
                    </div>
                    <div className="rounded-lg bg-[#070D1E]/70 border border-[#1E3361] px-1.5 py-1.5">
                      <p className="text-[9px] text-slate-400">總庫存成本</p>
                      <p className="text-xs font-bold text-slate-100 tabular-nums mt-0.5">
                        HK${Math.round(totalInvCost).toLocaleString()}
                      </p>
                      <p className="text-[9px] text-slate-500 tabular-nums">
                        死貨佔 {staleSharePct.toFixed(1)}%
                      </p>
                    </div>
                  </div>

                  {allZeroItems.length > 0 && showDeadStockDetail && (
                    <div className="space-y-1.5 p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[9px]">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setDeadStockScope('allZero')}
                            className={`px-2 py-0.5 rounded border font-semibold transition ${
                              deadStockScope === 'allZero'
                                ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                                : 'bg-[#070D1E]/70 border-[#253C73] text-slate-400'
                            }`}
                          >
                            全部零銷量 ({allZeroItems.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeadStockScope('stale')}
                            className={`px-2 py-0.5 rounded border font-semibold transition ${
                              deadStockScope === 'stale'
                                ? 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                                : 'bg-[#070D1E]/70 border-[#253C73] text-slate-400'
                            }`}
                          >
                            只睇確認滯銷 ({staleItems.length})
                          </button>
                        </div>
                        {missingCostCount > 0 && (
                          <span className="text-amber-300/90">
                            {missingCostCount} 款未填成本價，未計入金額
                          </span>
                        )}
                      </div>

                      {displayItems.length === 0 ? (
                        <p className="py-3 text-center text-[10px] text-slate-400">
                          {deadStockDays} 日門檻下暫無確認滯銷酒款，其餘屬新入貨或待觀察。
                        </p>
                      ) : (
                        <div className="max-h-64 overflow-y-auto divide-y divide-white/5 pr-1">
                          {displayItems.map((it) => {
                            const isPromo = it.sale_status === 'Promo';
                            const isBusy = togglingPromoWineId === it.wine_id;
                            const ageLabel =
                              it.days_since_sale !== null && it.days_since_sale !== undefined
                                ? `上次賣出 ${it.days_since_sale} 日前`
                                : it.days_since_restock !== null && it.days_since_restock !== undefined
                                  ? `入貨 ${it.days_since_restock} 日未動銷`
                                  : '暫無動銷紀錄';

                            return (
                              <div key={it.wine_id} className="py-2 flex items-center justify-between gap-2 text-[10px]">
                                <div className="min-w-0 space-y-0.5">
                                  <div className="flex items-center gap-1 flex-wrap">
                                    <span className="font-semibold text-slate-100 truncate">
                                      {it.wine_name} {it.vintage ? `(${it.vintage})` : ''}
                                    </span>
                                    <span
                                      className={`px-1 py-0.2 rounded border text-[9px] font-semibold shrink-0 ${
                                        it.bucket === 'stale'
                                          ? 'bg-rose-500/20 border-rose-400/45 text-rose-200'
                                          : 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                                      }`}
                                    >
                                      {it.bucket === 'stale' ? '確認滯銷' : '觀察中'}
                                    </span>
                                    {isPromo && (
                                      <span className="px-1 py-0.2 rounded bg-[#D4AF37]/20 border border-[#D4AF37]/50 text-[9px] font-semibold text-[#F0D283] shrink-0">
                                        Promo
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-slate-400 truncate">
                                    現存 {formatBottleGlass(it.current_stock, getWineGpb(it))}
                                    {' · '}
                                    {it.missing_cost ? (
                                      <span className="text-amber-300">未填入貨價</span>
                                    ) : (
                                      <span className={it.bucket === 'stale' ? 'text-rose-300 font-semibold tabular-nums' : 'text-slate-200 font-semibold tabular-nums'}>
                                        鎖死 HK${Math.round(Number(it.locked_value || 0)).toLocaleString()}
                                      </span>
                                    )}
                                    {' · '}
                                    {ageLabel}
                                    {it.gp_percent !== null && it.gp_percent !== undefined ? ` · GP ${it.gp_percent}%` : ''}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleTogglePromoStatus(it)}
                                  className={`shrink-0 px-2 py-1 rounded-lg border text-[10px] font-semibold transition disabled:opacity-50 ${
                                    isPromo
                                      ? 'bg-[#D4AF37]/25 border-[#D4AF37]/70 text-[#F0D283] hover:bg-[#D4AF37]/35'
                                      : 'bg-[#070D1E] border-[#253C73] text-slate-300 hover:border-[#D4AF37]/60 hover:text-[#F0D283]'
                                  }`}
                                >
                                  {isBusy ? '處理中...' : isPromo ? '取消 Promo' : '標記 Promo'}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

                        {Number(report?.wastageSummary?.clearCountAll || 0) > 0 && (
              <div
                id="wastage-summary-bar"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-rose-500/10 border border-rose-400/30 px-3 py-2 text-[10px] text-rose-200"
              >
                <span className="font-semibold">開瓶報損（已排除銷量／毛利）</span>
                <span className="tabular-nums">
                  近 30 日：{report.wastageSummary.clearCount30d} 次 · {Number(report.wastageSummary.bottles30d || 0).toFixed(2)} 支 · 成本 HK${Math.round(Number(report.wastageSummary.cost30d || 0)).toLocaleString()}
                  <span className="text-rose-300/75">（累計 {report.wastageSummary.clearCountAll} 次 / HK${Math.round(Number(report.wastageSummary.costAll || 0)).toLocaleString()}）</span>
                </span>
              </div>
            )}

            {Number(activeReport.summary.missingPriceSoldCount || 0) > 0 && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 px-3 py-2 text-[11px] text-amber-200">
                有 <strong>{activeReport.summary.missingPriceSoldCount}</strong> 款已賣出酒款未設售價，已暫緩計入總毛利。撳下面「填售價」即可即時重算。
              </div>
            )}

            {activeReport.items.length === 0 ? (
              <p className="text-slate-400 text-center py-4">{t.noData}</p>
            ) : (
              <div className="max-h-80 overflow-y-auto divide-y divide-[#1E3361] pr-1">
                {activeReport.items.map((row) => {
                  const hasPrice = Number(row.menu_price || 0) > 0;
                  const cost = Number(row.cost_price || 0);
                  const isEditing = editingPriceId === row.wine_id;

                  return (
                    <div key={row.wine_id} className="py-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-slate-200 truncate">{row.wine_name}</p>
                          <p className="text-[10px] text-slate-400">
                            成本 ${cost.toFixed(0)}{hasPrice ? ` · 售價 ${Number(row.menu_price).toFixed(0)}` : ''}{Number(row.sold_bottles || 0) > 0 ? ` · 已賣 ${row.sold_bottles} 支` : ''}
                          </p>
                        </div>

                        {hasPrice ? (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPriceId(isEditing ? null : row.wine_id);
                              setEditingPriceVal(String(Math.round(Number(row.menu_price))));
                            }}
                            className="text-[#F0D283] font-medium shrink-0 hover:underline"
                          >
                            GP ${Number(row.total_gross_profit || 0).toFixed(0)} ({row.gp_percent}%)
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPriceId(isEditing ? null : row.wine_id);
                              setEditingPriceVal(cost > 0 ? String(Math.round(cost * 3)) : '');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-amber-400/20 border border-amber-400/40 text-amber-200 text-[10px] font-semibold shrink-0 hover:bg-amber-400/30 transition"
                          >
                            填售價
                          </button>
                        )}
                      </div>

                      {isEditing && (
                        <div className="rounded-xl bg-[#070D1E] border border-[#D4AF37]/30 p-2.5 space-y-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {cost > 0 && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setEditingPriceVal(String(Math.round(cost * 2.5)))}
                                  className="px-2 py-0.5 rounded bg-[#142347] text-[10px] text-slate-200 hover:text-[#F0D283]"
                                >
                                  ×2.5 (${Math.round(cost * 2.5)})
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingPriceVal(String(Math.round(cost * 3)))}
                                  className="px-2 py-0.5 rounded bg-[#142347] text-[10px] text-slate-200 hover:text-[#F0D283]"
                                >
                                  ×3 (${Math.round(cost * 3)})
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingPriceVal(String(Math.round(cost / 0.35)))}
                                  className="px-2 py-0.5 rounded bg-[#142347] text-[10px] text-slate-200 hover:text-[#F0D283]"
                                >
                                  GP 65% (${Math.round(cost / 0.35)})
                                </button>
                              </>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={editingPriceVal}
                              onChange={(e) => setEditingPriceVal(e.target.value)}
                              placeholder="輸入餐廳售價 (HK$)"
                              className="flex-1 rounded-lg bg-[#0D1830] border border-[#1E3361] px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-[#D4AF37]"
                            />
                            <button
                              type="button"
                              disabled={savingPrice || !workspace?.id || Number(editingPriceVal) <= 0}
                              onClick={async () => {
                                try {
                                  setSavingPrice(true);
                                  const res = await fetch('/api/somm-jr/wines', {
                                    method: 'PATCH',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                      id: row.wine_id,
                                      workspaceId: workspace.id,
                                      menu_price: Number(editingPriceVal),
                                    }),
                                  });
                                  if (!res.ok) throw new Error('更新售價失敗');
                                  setEditingPriceId(null);
                                  setEditingPriceVal('');
                                  await refreshWorkspaceData(workspace.id);
                                  setStatusMessage(`已更新 ${row.wine_name} 售價為 ${Number(editingPriceVal).toFixed(0)}`);
                                } catch (err) {
                                  setStatusMessage(err.message || '更新售價失敗');
                                } finally {
                                  setSavingPrice(false);
                                }
                              }}
                              className="px-3 py-1.5 rounded-lg bg-[#D4AF37] text-[#070D1E] font-bold text-[11px] disabled:opacity-40"
                            >
                              {savingPrice ? '儲存中...' : '儲存'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingPriceId(null)}
                              className="px-2 py-1.5 rounded-lg text-slate-400 text-[11px] hover:text-slate-200"
                            >
                              取消
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>

      <GoldBottleLoader show={isGlobalBusy} message={globalBusyMessage} />

      {showManualModal && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/85 backdrop-blur-sm p-3 sm:p-5"
          onClick={() => setShowManualModal(false)}
        >
          <div
            className="relative w-full max-w-md max-h-[92vh] flex flex-col rounded-2xl bg-[#070D1E] border border-[#D4AF37]/55 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#D4AF37]/25 bg-[#0B152A]">
              <p className="text-xs font-bold text-[#F0D283] tracking-wide">
                {lang === 'en' ? 'Somm Jr. User Guide' : 'Somm Jr. 2.0 使用手冊'}
              </p>
              <button
                type="button"
                onClick={() => setShowManualModal(false)}
                className="px-2 py-0.5 rounded-lg bg-[#070D1E] border border-[#253C73] text-xs text-slate-300 hover:text-white"
              >
                ✕
              </button>
            </div>
            <div className="flex-1 overflow-y-auto bg-[#050A14] p-2">
              <img
                src="/manual.jpg"
                alt="Somm Jr. 2.0 使用手冊"
                className="w-full h-auto rounded-xl object-contain"
              />
            </div>
          </div>
        </div>
      )}

      <SommPitchCardModal
        open={showPitchModal}
        onClose={() => setShowPitchModal(false)}
        workspace={workspace}
        wines={wines}
        deadStock={report?.deadStock}
        lang={lang}
      />

      <nav className="fixed bottom-0 inset-x-0 z-40 bg-[#0A1329]/95 backdrop-blur-md border-t border-[#D4AF37]/25 shadow-[0_-8px_24px_rgba(0,0,0,0.45)] pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <div className="max-w-md mx-auto grid grid-cols-6 px-1 pt-1.5 text-[10px] text-center">
          <button
            type="button"
            onClick={() => setActivePanel('home')}
            className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition ${
              activePanel === 'home' ? 'text-[#F0D283] font-bold bg-[#D4AF37]/10' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {activePanel === 'home' && (
              <span className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-0.5 rounded-full bg-[#D4AF37]" />
            )}
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 10.5 12 3l9 7.5" />
              <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
            </svg>
            <span className="leading-none">{t.navHome}</span>
          </button>

                    <button
            type="button"
            onClick={() => setActivePanel('invoices')}
            className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition ${
              activePanel === 'invoices' ? 'text-[#F0D283] font-bold bg-[#D4AF37]/10' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {activePanel === 'invoices' && (
              <span className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-0.5 rounded-full bg-[#D4AF37]" />
            )}
            <div className="relative">
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 2h9l5 5v15l-3-2-2 2-3-2-3 2-3-2V2z" />
                <path d="M9 11h6M9 15h4" />
              </svg>
              {invoices.length > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#D4AF37] text-[#070D1E] text-[9px] font-bold flex items-center justify-center leading-none">
                  {invoices.length > 99 ? '99+' : invoices.length}
                </span>
              )}
            </div>
            <span className="leading-none">{t.navInvoice}</span>
          </button>

          <button
            type="button"
            onClick={() => setActivePanel('stock')}
            className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition ${
              activePanel === 'stock' ? 'text-[#F0D283] font-bold bg-[#D4AF37]/10' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
          {savedToast && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[60] px-5 py-2.5 rounded-full bg-emerald-600 text-white text-xs font-bold shadow-lg border border-emerald-300/40 pointer-events-none">
          ✓ {savedToast}
        </div>
      )}
        {activePanel === 'stock' && (
              <span className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-0.5 rounded-full bg-[#D4AF37]" />
            )}
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M8 22h8" />
              <path d="M12 15v7" />
              <path d="M7 3h10l-1 7a4 4 0 0 1-8 0L7 3z" />
            </svg>
            <span className="leading-none">{t.navStock}</span>
          </button>

          <button
            type="button"
            onClick={() => setActivePanel('report')}
            className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition ${
              activePanel === 'report' ? 'text-[#F0D283] font-bold bg-[#D4AF37]/10' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
        {activePanel === 'report' && (
              <span className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-0.5 rounded-full bg-[#D4AF37]" />
            )}
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 20V10" />
              <path d="M10 20V4" />
              <path d="M16 20v-7" />
              <path d="M2 20h20" />
            </svg>
            <span className="leading-none">{t.navProfit}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPitchModal(true)}
            className={`relative flex flex-col items-center justify-center gap-0.5 px-1 py-1.5 min-w-0 rounded-xl text-[10px] transition ${
              showPitchModal ? 'text-[#F0D283] font-bold bg-[#D4AF37]/10' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="4" y="3" width="16" height="18" rx="2.5" />
              <path d="M8 8h8" />
              <path d="M8 12h5" />
              <path d="M15.5 14.5l.75 1.65 1.65.75-1.65.75-.75 1.65-.75-1.65-1.65-.75 1.65-.75z" />
            </svg>
            <span className="truncate">{lang === 'en' ? 'Pitch' : '推銷卡'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSwitchModal(true)}
            className="relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-slate-400 hover:text-slate-200 transition"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M7 10h14l-4-4" />
              <path d="M17 14H3l4 4" />
            </svg>
            <span className="leading-none">{t.navSwitch}</span>
          </button>
        </div>
      </nav>

      <AuthSwitchModal
        open={showSwitchModal}
        onClose={() => setShowSwitchModal(false)}
        currentWorkspace={workspace}
        onWorkspaceSelected={async (ws, u) => {
          if (ws) {
            setWorkspace(ws);
            if (typeof refreshWorkspaceData === 'function') {
              await refreshWorkspaceData(ws.id);
            }
          }
          if (u?.full_name) {
            setStatusMessage(`已切換至：${ws?.restaurant_name || ''}（${u.full_name}）`);
          }
        }}
      />
    </div>
  );
}