'use client';

import { useEffect, useMemo, useState } from 'react';

const SCENARIOS = [
  { key: 'dinner', zh: '晚餐開檔', en: 'Dinner' },
  { key: 'lunch', zh: '午市輕鬆飲', en: 'Lunch' },
  { key: 'clearance', zh: '清尾促銷', en: 'Clearance' },
  { key: 'weekend', zh: '週末升賣', en: 'Weekend' },
];

const CATEGORY_PAIRING_FALLBACK = {
  Red: { zh: '配烤肉、牛扒、重口味醬汁主菜', en: 'Grilled meats, steak, rich mains' },
  White: { zh: '配海鮮、沙律、白肉或忌廉意粉', en: 'Seafood, salads, poultry, creamy pasta' },
  Sparkling: { zh: '作開胃餐前酒、配炸物或慶祝場合', en: 'Aperitif, fried bites, celebrations' },
  'Rosé': { zh: '配頭盤拼盤、地中海小菜或輕食', en: 'Charcuterie, starters, light plates' },
  Sweet: { zh: '配芝士拼盤、鵝肝或甜品', en: 'Cheese board, foie gras, desserts' },
  Sake: { zh: '配刺身、壽司、串燒或清蒸海鮮', en: 'Sashimi, sushi, skewers, steamed seafood' },
  Other: { zh: '視乎客人口味彈性配搭主菜或小食', en: 'Flexible pairing with starters or mains' },
};

const TAG_META = {
  PROMO: { zh: 'Promo', en: 'Promo', cls: 'bg-[#D4AF37]/25 border-[#D4AF37]/70 text-[#F0D283]' },
  STALE: { zh: '滯銷必推', en: 'Push Stock', cls: 'bg-rose-500/20 border-rose-400/50 text-rose-200' },
  WATCH: { zh: '觀察零銷', en: 'Slow Move', cls: 'bg-amber-500/20 border-amber-400/45 text-amber-200' },
  BTG: { zh: 'BTG 杯賣', en: 'BTG', cls: 'bg-sky-500/20 border-sky-400/45 text-sky-200' },
  HIGH_GP: { zh: '高毛利', en: 'High GP', cls: 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200' },
  STOCK: { zh: '現貨推介', en: 'In Stock', cls: 'bg-slate-500/20 border-slate-400/40 text-slate-200' },
};

function fmtQty(v) {
  const n = Number(v || 0);
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function getDefaultHeadline(scenario, lang) {
  const map = {
    dinner: { zh: '今晚開檔必推酒單', en: "Tonight's Floor Focus Wines" },
    lunch: { zh: '午市輕鬆飲精選', en: 'Lunch Easy-Pour Picks' },
    clearance: { zh: '清尾優先推銷清單', en: 'Priority Stock-Push List' },
    weekend: { zh: '週末聚會升賣推薦', en: 'Weekend Upsell Selection' },
  };
  return (map[scenario] || map.dinner)[lang];
}

function buildFallbackPitch(item, lang) {
  const pairingObj = CATEGORY_PAIRING_FALLBACK[item.category] || CATEGORY_PAIRING_FALLBACK.Other;
  const noteClean = String(item.notes || '').trim();
  const isBtg = item.sale_status === 'BTG';
  const isClearance = item.primaryTag === 'STALE' || item.primaryTag === 'PROMO';

  if (lang === 'en') {
    const hook = noteClean
      ? noteClean
      : isBtg
        ? 'Easy by-the-glass starter choice with clean balance and crowd appeal.'
        : isClearance
          ? 'Featured house pick tonight — great table value and limited bottles left.'
          : 'Smooth food-friendly pour that lifts the dining experience without overthinking.';
    const upsell = isBtg
      ? 'Offer a quick glass when guests browse starters.'
      : Number(item.current_stock || 0) <= 6 && Number(item.current_stock || 0) > 0
        ? `Only ${fmtQty(item.current_stock)} btl left — mention limited stock naturally.`
        : 'Suggest a bottle to share for tables of 2–4.';
    return { hook, pairing: pairingObj.en, upsell_tip: upsell };
  }

  const hook = noteClean
    ? noteClean
    : isBtg
      ? '入口順滑易飲，最啱客人睇緊餐牌時先試一杯打開胃口。'
      : isClearance
        ? '今晚重點推介款，性價比高而且存量有限，啱晒同枱客人分享。'
        : '容易襯餸又唔搶風頭，適合推介畀想飲得好啲但未有心水嘅客人。';
  const upsell = isBtg
    ? '落前菜時主動問一句「要唔要試杯開胃？」'
    : Number(item.current_stock || 0) <= 6 && Number(item.current_stock || 0) > 0
      ? `只剩 ${fmtQty(item.current_stock)} 支，介紹時可順帶提「最後幾支」。`
      : '兩至四人枱可主動推介開一整支分享。';
  return { hook, pairing: pairingObj.zh, upsell_tip: upsell };
}

function wrapCanvasText(ctx, text, maxWidth, maxLines = 3) {
  const source = String(text || '').replace(/\r/g, '').split('\n');
  const lines = [];

  for (const para of source) {
    const trimmed = para.trim();
    if (!trimmed) continue;

    // Split by words if predominantly ASCII spaces, otherwise character-by-character for CJK safety
    const hasCjk = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/.test(trimmed);
    const tokens = hasCjk ? Array.from(trimmed) : trimmed.split(/(\s+)/);
    let current = '';

    for (const token of tokens) {
      const test = current + token;
      if (ctx.measureText(test).width > maxWidth && current.trim()) {
        lines.push(current.trim());
        current = token.trimStart();
        if (lines.length >= maxLines) break;
      } else {
        current = test;
      }
    }
    if (lines.length < maxLines && current.trim()) {
      lines.push(current.trim());
    }
    if (lines.length >= maxLines) break;
  }

  if (lines.length === maxLines) {
    const last = lines[maxLines - 1];
    if (last.length > 1 && source.join(' ').length > lines.join('').length + 2) {
      lines[maxLines - 1] = last.slice(0, Math.max(1, last.length - 1)) + '…';
    }
  }
  return lines;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export default function SommPitchCardModal({
  open,
  onClose,
  workspace,
  wines = [],
  deadStock = null,
  lang = 'zh',
}) {
  const [cardLang, setCardLang] = useState(lang === 'en' ? 'en' : 'zh');
  const [scenario, setScenario] = useState('dinner');
  const [filterMode, setFilterMode] = useState('all');
  const [searchText, setSearchText] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [customNote, setCustomNote] = useState('');
  const [showInternalGp, setShowInternalGp] = useState(false);
  const [aiBriefing, setAiBriefing] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    setCardLang(lang === 'en' ? 'en' : 'zh');
  }, [lang, open]);

  const candidates = useMemo(() => {
    const dsList = Array.isArray(deadStock?.items) ? deadStock.items : [];
    const dsMap = new Map(dsList.map((it) => [String(it.wine_id), it]));
    const threshold = Number(deadStock?.thresholdDays || 30);

    return (Array.isArray(wines) ? wines : [])
      .filter((w) => w && w.is_active !== false && Number(w.current_stock || 0) > 0)
      .map((w) => {
        const idStr = String(w.id);
        const ds = dsMap.get(idStr);
        const sold30d = Number(ds?.sold_30d || 0);
        const dSale = ds?.days_since_sale;
        const dRestock = ds?.days_since_restock;
        const isStale =
          Boolean(ds) &&
          sold30d <= 0 &&
          ((dSale !== null && dSale !== undefined && Number(dSale) >= threshold) ||
            ((dSale === null || dSale === undefined) &&
              dRestock !== null &&
              dRestock !== undefined &&
              Number(dRestock) >= threshold));
        const isWatch = Boolean(ds) && sold30d <= 0 && !isStale;
        const isPromo = w.sale_status === 'Promo';
        const isBtg = w.sale_status === 'BTG';
        const menuPrice = Number(w.menu_price || 0);
        const costPrice = Number(w.cost_price || 0);
        const gpPercent =
          menuPrice > 0 && costPrice > 0
            ? Math.round(((menuPrice - costPrice) / menuPrice) * 100)
            : Number(w.gp_percent || 0) > 0
              ? Math.round(Number(w.gp_percent))
              : null;
        const lockedValue = Number(ds?.locked_value || Number(w.current_stock || 0) * costPrice || 0);

        let primaryTag = 'STOCK';
        let score = 10;
        if (isPromo) {
          primaryTag = 'PROMO';
          score += 100;
        } else if (isStale) {
          primaryTag = 'STALE';
          score += 80;
        } else if (isWatch) {
          primaryTag = 'WATCH';
          score += 55;
        } else if (isBtg) {
          primaryTag = 'BTG';
          score += 45;
        } else if (gpPercent !== null && gpPercent >= 65) {
          primaryTag = 'HIGH_GP';
          score += 35;
        }

        if (isBtg && primaryTag !== 'BTG') score += 15;
        if (gpPercent !== null) score += Math.min(25, Math.max(0, Math.round(gpPercent / 4)));
        if (isStale || isWatch) score += Math.min(20, Math.round(lockedValue / 1000));

        return {
          wine_id: idStr,
          wine_name: String(w.wine_name || '').trim(),
          vintage: String(w.vintage || 'NV').trim() || 'NV',
          category: String(w.category || 'Other').trim(),
          sale_status: String(w.sale_status || 'Active').trim(),
          supplier_name: String(w.supplier_name || '').trim(),
          current_stock: Number(w.current_stock || 0),
          cost_price: costPrice,
          menu_price: menuPrice,
          gp_percent: gpPercent,
          locked_value: Math.round(lockedValue),
          notes: String(w.notes || '').trim(),
          isPromo,
          isStale,
          isWatch,
          isBtg,
          primaryTag,
          score,
        };
      })
      .sort((a, b) => b.score - a.score || b.locked_value - a.locked_value);
  }, [wines, deadStock]);

  // Reset smart picks whenever modal opens
  useEffect(() => {
    if (!open) return;
    setAiBriefing(null);
    setFeedback('');
    setSelectedIds(candidates.slice(0, 3).map((c) => c.wine_id));
  }, [open, candidates.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const filteredCandidates = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return candidates.filter((c) => {
      if (filterMode === 'promo' && !c.isPromo) return false;
      if (filterMode === 'slow' && !c.isStale && !c.isWatch) return false;
      if (filterMode === 'btg' && !c.isBtg) return false;
      if (filterMode === 'gp' && !(c.gp_percent !== null && c.gp_percent >= 60)) return false;
      if (q && !`${c.wine_name} ${c.vintage} ${c.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [candidates, filterMode, searchText]);

  const selectedWines = useMemo(() => {
    const map = new Map(candidates.map((c) => [c.wine_id, c]));
    return selectedIds.map((id) => map.get(id)).filter(Boolean);
  }, [candidates, selectedIds]);

  const aiPitchMap = useMemo(() => {
    const map = new Map();
    if (Array.isArray(aiBriefing?.pitches)) {
      for (const p of aiBriefing.pitches) {
        map.set(String(p.wine_id), p);
      }
    }
    return map;
  }, [aiBriefing]);

  const [dateLabel, setDateLabel] = useState('');

  useEffect(() => {
    try {
      setDateLabel(
        new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Hong_Kong',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date())
      );
    } catch {
      setDateLabel(new Date().toISOString().slice(0, 10));
    }
  }, [open]);

  const restaurantName = workspace?.restaurant_name || 'Somm Jr.';
  const activeHeadline = aiBriefing?.headline || getDefaultHeadline(scenario, cardLang);
  const activeOpening =
    aiBriefing?.opening_line ||
    (cardLang === 'en'
      ? 'Quick 10-second pre-shift focus — keep these pours top of mind tonight.'
      : '開檔前 10 秒速睇：今晚主動留意客人餐牌需求，優先推介以下精選。');
  const activeReminder =
    aiBriefing?.team_reminder ||
    (cardLang === 'en'
      ? 'Update stock counts promptly after service.'
      : '收檔前記得即時扣數或更新剩餘支數。');

  const whatsappText = useMemo(() => {
    const header =
      cardLang === 'en'
        ? `🍷 ${restaurantName} | ${activeHeadline} (${dateLabel})`
        : `🍷 ${restaurantName}｜${activeHeadline}（${dateLabel}）`;
    const intro = customNote.trim()
      ? `${activeOpening}\n${cardLang === 'en' ? 'Note' : '備註'}: ${customNote.trim()}`
      : activeOpening;

    const blocks = selectedWines.map((item, idx) => {
      const pitch = aiPitchMap.get(item.wine_id) || buildFallbackPitch(item, cardLang);
      const tagText = TAG_META[item.primaryTag]?.[cardLang] || '';
      const priceText =
        item.menu_price > 0
          ? `HK$${Math.round(item.menu_price).toLocaleString()}`
          : cardLang === 'en'
            ? 'Price TBC'
            : '待定價';
      const stockText =
        cardLang === 'en'
          ? `${fmtQty(item.current_stock)} btl`
          : `剩 ${fmtQty(item.current_stock)} 支`;
      const gpLine =
        showInternalGp && item.gp_percent !== null
          ? ` | GP ${item.gp_percent}%`
          : '';

      return [
        `${idx + 1}. ${item.wine_name} (${item.vintage}) [${tagText}]`,
        `   ${priceText} · ${stockText}${gpLine}`,
        `   💬 ${pitch.hook}`,
        `   🍽 ${pitch.pairing}`,
        `   ⚡ ${pitch.upsell_tip}`,
      ].join('\n');
    });

    return [header, '', intro, '', ...blocks.map((b) => b + '\n'), `📌 ${activeReminder}`]
      .join('\n')
      .trim();
  }, [
    activeHeadline,
    activeOpening,
    activeReminder,
    aiPitchMap,
    cardLang,
    customNote,
    dateLabel,
    restaurantName,
    selectedWines,
    showInternalGp,
  ]);

  function flashMsg(msg) {
    setFeedback(msg);
    setTimeout(() => {
      setFeedback((curr) => (curr === msg ? '' : curr));
    }, 3200);
  }

  function toggleWine(idStr) {
    setAiBriefing(null);
    setSelectedIds((prev) => {
      if (prev.includes(idStr)) return prev.filter((x) => x !== idStr);
      if (prev.length >= 6) {
        flashMsg(cardLang === 'en' ? 'Max 6 wines per card' : '每張推銷卡最多揀 6 款');
        return prev;
      }
      return [...prev, idStr];
    });
  }

  function applyQuickPreset(mode) {
    setAiBriefing(null);
    if (mode === 'promo') {
      const picks = candidates.filter((c) => c.isPromo || c.isStale).slice(0, 4);
      setSelectedIds((picks.length > 0 ? picks : candidates.slice(0, 3)).map((c) => c.wine_id));
      setScenario('clearance');
    } else if (mode === 'btg') {
      const picks = candidates.filter((c) => c.isBtg).slice(0, 4);
      setSelectedIds((picks.length > 0 ? picks : candidates.slice(0, 3)).map((c) => c.wine_id));
      setScenario('lunch');
    } else {
      setSelectedIds(candidates.slice(0, 3).map((c) => c.wine_id));
      setScenario('dinner');
    }
  }

  async function handleAiPolish() {
    if (selectedWines.length === 0) return;
    setAiLoading(true);
    setFeedback('');
    try {
      const res = await fetch('/api/somm-jr/briefing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          restaurantName,
          lang: cardLang,
          scenario,
          customNote,
          wines: selectedWines.map((w) => ({
            wine_id: w.wine_id,
            wine_name: w.wine_name,
            vintage: w.vintage,
            category: w.category,
            sale_status: w.sale_status,
            current_stock: w.current_stock,
            menu_price: w.menu_price,
            tag: TAG_META[w.primaryTag]?.[cardLang] || '',
            notes: w.notes,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'AI 潤飾失敗');
      }
      setAiBriefing(data);
      flashMsg(cardLang === 'en' ? 'AI talking points ready' : '已用 AI 潤飾樓面話術');
    } catch (err) {
      flashMsg(err?.message || (cardLang === 'en' ? 'AI unavailable, using instant card' : 'AI 暫時未能連線，請用即時版'));
    } finally {
      setAiLoading(false);
    }
  }

  async function handleCopyWhatsapp() {
    if (selectedWines.length === 0) return;
    try {
      await navigator.clipboard.writeText(whatsappText);
      flashMsg(cardLang === 'en' ? 'Copied WhatsApp briefing' : '已複製 WhatsApp 開檔 Briefing');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = whatsappText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      flashMsg(cardLang === 'en' ? 'Copied WhatsApp briefing' : '已複製 WhatsApp 開檔 Briefing');
    }
  }

  async function handleDownloadPng() {
    if (selectedWines.length === 0) return;
    try {
      if (document?.fonts?.ready) {
        await document.fonts.ready;
      }
      const W = 1080;
      const H = 1350;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');

      // Deep navy luxury backdrop
      const grad = ctx.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, '#070D1E');
      grad.addColorStop(0.55, '#0D1830');
      grad.addColorStop(1, '#081024');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      // Subtle gold outer frame
      ctx.strokeStyle = 'rgba(212,175,55,0.45)';
      ctx.lineWidth = 3;
      drawRoundedRect(ctx, 36, 36, W - 72, H - 72, 28);
      ctx.stroke();

      const padX = 76;
      const contentW = W - padX * 2;
      const fontStack = '"PingFang HK", "Noto Sans TC", "Microsoft JhengHei", system-ui, sans-serif';

      // Brand header
      ctx.fillStyle = '#D4AF37';
      ctx.font = `700 24px ${fontStack}`;
      ctx.fillText(`SOMM JR. · ${restaurantName.toUpperCase()}`, padX, 102);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#94A3B8';
      ctx.font = `600 22px ${fontStack}`;
      ctx.fillText(dateLabel, W - padX, 102);
      ctx.textAlign = 'left';

      // Main headline
      ctx.fillStyle = '#F8FAFC';
      ctx.font = `800 50px ${fontStack}`;
      const headlineLines = wrapCanvasText(ctx, activeHeadline, contentW, 2);
      let y = 166;
      for (const ln of headlineLines) {
        ctx.fillText(ln, padX, y);
        y += 60;
      }

      // Opening line
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `500 24px ${fontStack}`;
      const introStr = customNote.trim() ? `${activeOpening} (${customNote.trim()})` : activeOpening;
      const introLines = wrapCanvasText(ctx, introStr, contentW, 2);
      y += 4;
      for (const ln of introLines) {
        ctx.fillText(ln, padX, y);
        y += 34;
      }

      // Divider
      y += 14;
      ctx.strokeStyle = 'rgba(212,175,55,0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(W - padX, y);
      ctx.stroke();
      y += 28;

      // Dynamic card height for 1..6 wines
      const footerReserve = 128;
      const availH = H - y - footerReserve;
      const count = selectedWines.length;
      const gap = count >= 5 ? 14 : 20;
      const cardH = Math.min(260, Math.floor((availH - gap * (count - 1)) / count));
      const compact = cardH < 175;

      for (let i = 0; i < count; i++) {
        const item = selectedWines[i];
        const pitch = aiPitchMap.get(item.wine_id) || buildFallbackPitch(item, cardLang);
        const tagLabel = TAG_META[item.primaryTag]?.[cardLang] || '';

        drawRoundedRect(ctx, padX, y, contentW, cardH, 20);
        ctx.fillStyle = 'rgba(19, 34, 68, 0.85)';
        ctx.fill();
        ctx.strokeStyle = item.isPromo || item.isStale ? 'rgba(212,175,55,0.55)' : 'rgba(56,92,158,0.55)';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Wine index & name
        const innerX = padX + 26;
        const innerW = contentW - 52;
        const titleFont = compact ? 25 : 28;
        ctx.font = `700 ${titleFont}px ${fontStack}`;
        ctx.fillStyle = '#F0D283';
        const priceBadge =
          item.menu_price > 0
            ? `HK$${Math.round(item.menu_price).toLocaleString()}`
            : cardLang === 'en'
              ? 'TBC'
              : '待定價';
        ctx.textAlign = 'right';
        ctx.fillText(priceBadge, padX + contentW - 26, y + (compact ? 38 : 44));
        ctx.textAlign = 'left';

        const priceW = ctx.measureText(priceBadge).width + 24;
        ctx.fillStyle = '#F8FAFC';
        const titleLine = wrapCanvasText(
          ctx,
          `${i + 1}. ${item.wine_name} (${item.vintage})`,
          innerW - priceW,
          1
        )[0];
        ctx.fillText(titleLine || item.wine_name, innerX, y + (compact ? 38 : 44));

        // Meta row
        let lineY = y + (compact ? 66 : 76);
        ctx.font = `600 ${compact ? 18 : 20}px ${fontStack}`;
        ctx.fillStyle = '#93C5FD';
        const stockText =
          cardLang === 'en'
            ? `${fmtQty(item.current_stock)} btl left`
            : `現存 ${fmtQty(item.current_stock)} 支`;
        const gpText =
          showInternalGp && item.gp_percent !== null ? ` · GP ${item.gp_percent}%` : '';
        ctx.fillText(`[${tagLabel}]  ${item.category} · ${stockText}${gpText}`, innerX, lineY);

        // Hook
        lineY += compact ? 28 : 34;
        ctx.font = `500 ${compact ? 19 : 22}px ${fontStack}`;
        ctx.fillStyle = '#E2E8F0';
        const hookLines = wrapCanvasText(ctx, pitch.hook, innerW, compact ? 1 : 2);
        for (const hl of hookLines) {
          ctx.fillText(hl, innerX, lineY);
          lineY += compact ? 24 : 29;
        }

        // Pairing & tip
        if (lineY + 18 < y + cardH - 12) {
          ctx.font = `500 ${compact ? 17 : 19}px ${fontStack}`;
          ctx.fillStyle = '#FDE68A';
          const detailStr = compact
            ? `${cardLang === 'en' ? 'Pair' : '配餐'}: ${pitch.pairing}`
            : `${cardLang === 'en' ? 'Pair' : '配餐'}: ${pitch.pairing}   |   ${pitch.upsell_tip}`;
          const detLines = wrapCanvasText(ctx, detailStr, innerW, 1);
          if (detLines[0]) {
            ctx.fillText(detLines[0], innerX, Math.min(y + cardH - 18, lineY + 4));
          }
        }

        y += cardH + gap;
      }

      // Footer bar
      ctx.strokeStyle = 'rgba(212,175,55,0.28)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(padX, H - 104);
      ctx.lineTo(W - padX, H - 104);
      ctx.stroke();

      ctx.fillStyle = '#CBD5E1';
      ctx.font = `600 21px ${fontStack}`;
      const remLine = wrapCanvasText(ctx, `📌 ${activeReminder}`, contentW - 180, 1)[0];
      ctx.fillText(remLine || activeReminder, padX, H - 64);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#D4AF37';
      ctx.font = `700 20px ${fontStack}`;
      ctx.fillText('Powered by Somm Jr.', W - padX, H - 64);
      ctx.textAlign = 'left';

      const safeName = restaurantName.replace(/[^a-zA-Z0-9\u4e00-\u9fff_-]/g, '_').slice(0, 24) || 'somm';
      canvas.toBlob((blob) => {
        if (!blob) {
          flashMsg('圖片匯出失敗');
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${safeName}_pitch_card_${dateLabel}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        flashMsg(cardLang === 'en' ? 'Downloaded PNG pitch card' : '已下載 PNG 推銷卡');
      }, 'image/png');
    } catch (err) {
      flashMsg(err?.message || '產生圖片失敗');
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[#0B152A] border border-[#D4AF37]/40 shadow-2xl p-4 space-y-3 text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-[#1E3361] pb-2.5">
          <div>
            <p className="text-[10px] font-bold tracking-wider text-[#D4AF37] uppercase">
              Somm Jr. · Daily Briefing
            </p>
            <h2 className="text-base font-bold text-slate-100">
              {cardLang === 'en' ? "Today's Somm Pitch Card" : '今日店長／Somm 推銷卡'}
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setAiBriefing(null);
                setCardLang((p) => (p === 'zh' ? 'en' : 'zh'));
              }}
              className="px-2 py-1 rounded-lg bg-[#070D1E] border border-[#253C73] text-[10px] font-semibold text-[#F0D283] hover:border-[#D4AF37]/60"
            >
              {cardLang === 'zh' ? '繁 / EN' : 'EN / 繁'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-2 py-1 rounded-lg bg-[#070D1E] border border-[#253C73] text-[11px] text-slate-300 hover:text-white"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Quick presets + scenario */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
          <div className="flex flex-wrap gap-1">
            {SCENARIOS.map((sc) => (
              <button
                key={sc.key}
                type="button"
                onClick={() => {
                  setAiBriefing(null);
                  setScenario(sc.key);
                }}
                className={`px-2 py-1 rounded-lg border font-semibold transition ${
                  scenario === sc.key
                    ? 'bg-[#D4AF37]/20 border-[#D4AF37]/70 text-[#F0D283]'
                    : 'bg-[#070D1E] border-[#1E3361] text-slate-300 hover:border-[#D4AF37]/40'
                }`}
              >
                {sc[cardLang]}
              </button>
            ))}
          </div>

          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => applyQuickPreset('promo')}
              className="px-2 py-1 rounded-lg bg-rose-500/15 border border-rose-400/40 text-rose-200 font-semibold hover:bg-rose-500/25"
            >
              {cardLang === 'en' ? 'Push Slow' : '快選 Promo/滯銷'}
            </button>
            <button
              type="button"
              onClick={() => applyQuickPreset('btg')}
              className="px-2 py-1 rounded-lg bg-sky-500/15 border border-sky-400/40 text-sky-200 font-semibold hover:bg-sky-500/25"
            >
              BTG
            </button>
          </div>
        </div>

        {/* Optional manager note */}
        <input
          type="text"
          value={customNote}
          onChange={(e) => {
            setAiBriefing(null);
            setCustomNote(e.target.value);
          }}
          placeholder={
            cardLang === 'en'
              ? 'Optional shift note (e.g. Oyster promo tonight, push crisp whites)'
              : '可選店長備註（例：今晚有生蠔推廣，優先推清爽白酒）'
          }
          className="w-full rounded-xl bg-[#070D1E] border border-[#1E3361] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#D4AF37]/60"
        />

        {/* Wine selector */}
        <div className="rounded-xl bg-[#070D1E]/80 border border-[#1E3361] p-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
            <span className="font-semibold text-slate-200">
              {cardLang === 'en'
                ? `Select wines (${selectedIds.length}/6)`
                : `揀選推銷酒款（已揀 ${selectedIds.length} / 6）`}
            </span>
            <div className="flex flex-wrap gap-1">
              {[
                { key: 'all', zh: '全部', en: 'All' },
                { key: 'promo', zh: 'Promo', en: 'Promo' },
                { key: 'slow', zh: '滯銷/觀察', en: 'Slow' },
                { key: 'btg', zh: 'BTG', en: 'BTG' },
                { key: 'gp', zh: 'GP≥60%', en: 'GP≥60%' },
              ].map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setFilterMode(f.key)}
                  className={`px-1.5 py-0.5 rounded border font-semibold ${
                    filterMode === f.key
                      ? 'bg-[#D4AF37]/20 border-[#D4AF37]/60 text-[#F0D283]'
                      : 'bg-[#0B152A] border-[#1E3361] text-slate-400'
                  }`}
                >
                  {f[cardLang]}
                </button>
              ))}
            </div>
          </div>

          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder={cardLang === 'en' ? 'Search wine name...' : '搜尋酒名／年份／分類...'}
            className="w-full rounded-lg bg-[#0B152A] border border-[#1E3361] px-2.5 py-1.5 text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#D4AF37]/50"
          />

          {filteredCandidates.length === 0 ? (
            <p className="text-center text-[11px] text-slate-400 py-3">
              {cardLang === 'en' ? 'No matching in-stock wines.' : '無符合條件嘅有貨酒款。'}
            </p>
          ) : (
            <div className="max-h-40 overflow-y-auto divide-y divide-[#1E3361]/70 pr-1">
              {filteredCandidates.map((item) => {
                const checked = selectedIds.includes(item.wine_id);
                const meta = TAG_META[item.primaryTag] || TAG_META.STOCK;
                return (
                  <label
                    key={item.wine_id}
                    className={`flex items-center justify-between gap-2 py-1.5 px-1.5 rounded-lg cursor-pointer transition ${
                      checked ? 'bg-[#D4AF37]/10' : 'hover:bg-[#142347]/40'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleWine(item.wine_id)}
                        className="accent-[#D4AF37] shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-slate-100 truncate">
                          {item.wine_name} ({item.vintage})
                        </p>
                        <p className="text-[9px] text-slate-400 truncate">
                          {item.menu_price > 0 ? `HK$${Math.round(item.menu_price)}` : '待定價'}
                          {' · '}剩 {fmtQty(item.current_stock)} 支
                          {showInternalGp && item.gp_percent !== null ? ` · GP ${item.gp_percent}%` : ''}
                        </p>
                      </div>
                    </div>
                    <span className={`shrink-0 px-1.5 py-0.5 rounded border text-[9px] font-semibold ${meta.cls}`}>
                      {meta[cardLang]}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        {/* Live Card Preview */}
        <div className="rounded-2xl bg-gradient-to-br from-[#070D1E] via-[#0E1A35] to-[#081126] border border-[#D4AF37]/45 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[9px] font-bold tracking-widest text-[#D4AF37] uppercase">
                {restaurantName} · {dateLabel}
              </p>
              <h3 className="text-sm font-bold text-slate-50">{activeHeadline}</h3>
            </div>
            <label className="inline-flex items-center gap-1.5 text-[10px] text-slate-300 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={showInternalGp}
                onChange={(e) => setShowInternalGp(e.target.checked)}
                className="accent-[#D4AF37]"
              />
              {cardLang === 'en' ? 'Show GP%' : '顯示 GP%'}
            </label>
          </div>

          <p className="text-[11px] text-slate-300">{activeOpening}</p>

          {selectedWines.length === 0 ? (
            <p className="text-center text-[11px] text-slate-400 py-4">
              {cardLang === 'en' ? 'Pick at least 1 wine above.' : '請喺上面揀選至少 1 款推銷酒。'}
            </p>
          ) : (
            <div className="space-y-2">
              {selectedWines.map((item, idx) => {
                const pitch = aiPitchMap.get(item.wine_id) || buildFallbackPitch(item, cardLang);
                const meta = TAG_META[item.primaryTag] || TAG_META.STOCK;
                return (
                  <div
                    key={item.wine_id}
                    className="rounded-xl bg-[#0D1830]/85 border border-[#253C73]/80 p-2.5 space-y-1 text-[10px]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold text-slate-100 truncate">
                          {idx + 1}. {item.wine_name} ({item.vintage})
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[9px] text-slate-400">
                          <span className={`px-1 py-0.2 rounded border font-semibold ${meta.cls}`}>
                            {meta[cardLang]}
                          </span>
                          <span>{item.category}</span>
                          <span>· 剩 {fmtQty(item.current_stock)} 支</span>
                          {showInternalGp && item.gp_percent !== null && (
                            <span className="text-emerald-300 font-semibold">· GP {item.gp_percent}%</span>
                          )}
                        </div>
                      </div>
                      <span className="shrink-0 text-[11px] font-bold text-[#F0D283] tabular-nums">
                        {item.menu_price > 0 ? `HK$${Math.round(item.menu_price).toLocaleString()}` : '待定價'}
                      </span>
                    </div>
                    <p className="text-slate-200 leading-relaxed">💬 {pitch.hook}</p>
                    <p className="text-amber-200/90">🍽 {pitch.pairing}</p>
                    <p className="text-sky-200/90">⚡ {pitch.upsell_tip}</p>
                  </div>
                );
              })}
            </div>
          )}

          <p className="text-[10px] text-slate-400 border-t border-[#1E3361] pt-2">
            📌 {activeReminder}
          </p>
        </div>

        {/* Feedback */}
        {feedback && (
          <div className="rounded-lg bg-emerald-500/15 border border-emerald-400/40 px-3 py-1.5 text-[11px] text-emerald-200 text-center">
            {feedback}
          </div>
        )}

        {/* Action buttons */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
          <button
            type="button"
            disabled={aiLoading || selectedWines.length === 0}
            onClick={handleAiPolish}
            className="px-2.5 py-2 rounded-xl bg-violet-500/20 border border-violet-400/50 text-[11px] font-bold text-violet-200 hover:bg-violet-500/30 disabled:opacity-40 transition"
          >
            {aiLoading
              ? cardLang === 'en'
                ? 'Polishing...'
                : 'AI 潤飾中...'
              : cardLang === 'en'
                ? '✨ AI Polish'
                : '✨ AI 潤飾話術'}
          </button>

          <button
            type="button"
            disabled={selectedWines.length === 0}
            onClick={handleCopyWhatsapp}
            className="px-2.5 py-2 rounded-xl bg-[#D4AF37] text-[#070D1E] text-[11px] font-bold hover:bg-[#F0D283] disabled:opacity-40 transition"
          >
            {cardLang === 'en' ? 'Copy Text' : '複製 WhatsApp'}
          </button>

          <a
            href={`https://wa.me/?text=${encodeURIComponent(whatsappText)}`}
            target="_blank"
            rel="noreferrer"
            className={`px-2.5 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/30 text-center transition ${
              selectedWines.length === 0 ? 'pointer-events-none opacity-40' : ''
            }`}
          >
            {cardLang === 'en' ? 'Send WA' : '開啟 WhatsApp'}
          </a>

          <button
            type="button"
            disabled={selectedWines.length === 0}
            onClick={handleDownloadPng}
            className="px-2.5 py-2 rounded-xl bg-sky-500/20 border border-sky-400/50 text-[11px] font-bold text-sky-200 hover:bg-sky-500/30 disabled:opacity-40 transition"
          >
            {cardLang === 'en' ? 'Save PNG' : '下載推銷卡圖'}
          </button>
        </div>
      </div>
    </div>
  );
}
