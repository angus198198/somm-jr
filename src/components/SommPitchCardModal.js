'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import GoldBottleLoader from '@/components/GoldBottleLoader';

const SCENARIOS = [
  { key: 'dinner', zh: '晚餐開檔', en: 'Dinner', tagEn: "TONIGHT'S FOCUS" },
  { key: 'lunch', zh: '午市輕鬆飲', en: 'Lunch', tagEn: 'LUNCH POUR FOCUS' },
  { key: 'clearance', zh: '清尾促銷', en: 'Clearance', tagEn: 'STOCK PUSH FOCUS' },
  { key: 'weekend', zh: '週末升賣', en: 'Weekend', tagEn: 'WEEKEND UPSELL' },
];

const CATEGORY_PAIRING_FALLBACK = {
  Red: { zh: '炭烤肉眼扒、肉醬意粉、燒春雞或重口味醬汁主菜', en: 'Grilled steak, meat pasta, roast poultry' },
  White: { zh: '新鮮生蠔、香煎海鱸魚、沙律或忌廉意粉', en: 'Oysters, sea bass, salads, creamy pasta' },
  Sparkling: { zh: '開胃餐前酒、海鮮拼盤、炸物小食或慶祝場合', en: 'Aperitif, seafood platter, fried bites' },
  'Rosé': { zh: '頭盤冷肉拼盤、地中海小菜或輕食沙律', en: 'Charcuterie, starters, light plates' },
  Sweet: { zh: '芝士拼盤、鵝肝或精緻甜品', en: 'Cheese board, foie gras, desserts' },
  Sake: { zh: '刺身、壽司、串燒或清蒸海鮮', en: 'Sashimi, sushi, skewers, steamed seafood' },
  Other: { zh: '視乎客人口味彈性配搭前菜或主菜', en: 'Flexible pairing with starters or mains' },
};

const TAG_META = {
  PROMO: {
    zh: 'PROMO · 促銷必推',
    en: 'PROMO · FEATURED',
    shortZh: 'Promo',
    shortEn: 'Promo',
    cls: 'border-[#E6B84C]/80 text-[#F5D67B]',
    stroke: '#E6B84C',
    text: '#F5D67B',
    cardBorder: 'rgba(218, 179, 86, 0.72)',
  },
  STALE: {
    zh: 'PUSH · 滯銷必推',
    en: 'PUSH · SLOW STOCK',
    shortZh: '滯銷必推',
    shortEn: 'Push Stock',
    cls: 'border-rose-400/80 text-rose-200',
    stroke: '#FB7185',
    text: '#FECDD3',
    cardBorder: 'rgba(251, 113, 133, 0.62)',
  },
  WATCH: {
    zh: 'WATCH · 觀察零銷',
    en: 'WATCH · SLOW MOVE',
    shortZh: '觀察零銷',
    shortEn: 'Slow Move',
    cls: 'border-amber-400/80 text-amber-200',
    stroke: '#FBBF24',
    text: '#FDE68A',
    cardBorder: 'rgba(245, 190, 75, 0.60)',
  },
  BTG: {
    zh: 'BTG · 杯賣熱推',
    en: 'BTG · BY THE GLASS',
    shortZh: 'BTG 杯賣',
    shortEn: 'BTG',
    cls: 'border-sky-400/75 text-sky-200',
    stroke: '#60A5FA',
    text: '#BAE6FD',
    cardBorder: 'rgba(196, 165, 86, 0.65)',
  },
  HIGH_GP: {
    zh: 'HIGH GP · 旗艦精選',
    en: 'HIGH GP · SIGNATURE',
    shortZh: '高毛利',
    shortEn: 'High GP',
    cls: 'border-emerald-400/75 text-emerald-200',
    stroke: '#4ADE80',
    text: '#BBF7D0',
    cardBorder: 'rgba(205, 170, 82, 0.65)',
  },
  STOCK: {
    zh: 'HOUSE · 現貨推介',
    en: 'HOUSE · IN STOCK',
    shortZh: '現貨推介',
    shortEn: 'In Stock',
    cls: 'border-[#C5A059]/70 text-[#E6D19C]',
    stroke: '#C5A059',
    text: '#E6D19C',
    cardBorder: 'rgba(197, 160, 89, 0.55)',
  },
};

function fmtQty(v) {
  const n = Number(v || 0);
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function getDefaultHeadline(scenario, lang) {
  const map = {
    dinner: { zh: '今日店長／SOMM 推銷卡', en: "TODAY'S SOMM PITCH CARD" },
    lunch: { zh: '午市輕鬆飲推銷卡', en: 'LUNCH EASY-POUR CARD' },
    clearance: { zh: '清尾促銷重點推銷卡', en: 'PRIORITY STOCK-PUSH CARD' },
    weekend: { zh: '週末聚會升賣推銷卡', en: 'WEEKEND UPSELL CARD' },
  };
  return (map[scenario] || map.dinner)[lang];
}

function getScenarioTagEn(scenario) {
  return (SCENARIOS.find((s) => s.key === scenario) || SCENARIOS[0]).tagEn;
}

function getDefaultOpening(scenario, lang) {
  const map = {
    dinner: {
      zh: '把握前菜、主菜配酒機會，主動推介以下精選，為客人提升晚餐體驗！',
      en: 'Spot pairing opportunities at starters & mains, and spotlight these picks tonight!',
    },
    lunch: {
      zh: '午市節奏快，主打清爽易入口酒款，鼓勵客人輕鬆試杯配午市套餐！',
      en: 'Lunch moves fast — spotlight crisp, easy-drinking pours for a relaxed glass with lunch!',
    },
    clearance: {
      zh: '今日重點清貨目標！以下酒款性價比極高且存量有限，請主動優先推介！',
      en: 'Priority stock-push shift! High-value bottles with limited stock — pitch these first!',
    },
    weekend: {
      zh: '週末多人聚會與慶祝枱多，主動推開整支分享，把握升賣好時機！',
      en: 'Weekend groups & celebrations — suggest full bottles to share and maximize table upsell!',
    },
  };
  return (map[scenario] || map.dinner)[lang];
}

function getDefaultReminder(scenario, lang) {
  const map = {
    dinner: {
      zh: '今晚出酒請即時於 Somm Jr. 扣數，紅酒留意醒酒時間，白酒保持冰凍！',
      en: 'Deduct bottles promptly in Somm Jr. — mind decanting for reds & chill for whites.',
    },
    lunch: {
      zh: '午市開瓶請記低開瓶時間與杯數，記得即時扣減 BTG 確保餘杯準確！',
      en: 'Track opened bottles and deduct BTG glasses immediately to keep lunch counts accurate.',
    },
    clearance: {
      zh: '推完即刻於 Somm Jr. 扣數，賣到剩最後 2 支請即刻通知店長／吧台！',
      en: 'Deduct immediately after each sale and alert the manager when 2 bottles remain.',
    },
    weekend: {
      zh: '週末繁忙記得隨時留意多人枱續酒機會，收檔前核對庫存！',
      en: 'Watch group tables for second-bottle opportunities and verify stock before close.',
    },
  };
  return (map[scenario] || map.dinner)[lang];
}

function buildFallbackPitch(item, lang, scenario = 'dinner') {
  const pairingObj = CATEGORY_PAIRING_FALLBACK[item.category] || CATEGORY_PAIRING_FALLBACK.Other;
  const noteClean = String(item.notes || '').trim();
  const isBtg = item.sale_status === 'BTG';
  const stockQty = Number(item.current_stock || 0);
  const stockStr = fmtQty(stockQty);

  if (lang === 'en') {
    const byScenario = {
      dinner: {
        hook: noteClean || (isBtg
          ? 'Refined by-the-glass opener that elevates starters before the main course arrives.'
          : 'Balanced, food-driven pour built to complement tonight’s signature dinner plates.'),
        upsell: isBtg
          ? 'At menu drop: "Would you like to begin tonight with a chilled glass?"'
          : 'For dinner tables of 2–4: suggest a full bottle to pair smoothly across courses.',
      },
      lunch: {
        hook: noteClean || (isBtg
          ? 'Light, crisp and easy-drinking — ideal for a refreshing midday glass.'
          : 'Fresh, approachable style that keeps lunch effortless without feeling heavy.'),
        upsell: 'For lunch sets: "Care to add a light glass to refresh the meal?"',
      },
      clearance: {
        hook: noteClean || 'Manager’s value pick — limited stock remaining, strong flavor for the price.',
        upsell: stockQty > 0 && stockQty <= 6
          ? `Only ${stockStr} btl left — mention it’s the last few bottles available!`
          : 'Highlight limited-time value: "Great pick if you want standout quality today."',
      },
      weekend: {
        hook: noteClean || 'Crowd-pleasing celebration bottle — lively, expressive and made for sharing.',
        upsell: 'For groups of 3+: "This shines best as a bottle to share with the table!"',
      },
    };
    const picked = byScenario[scenario] || byScenario.dinner;
    return { hook: picked.hook, pairing: pairingObj.en, upsell_tip: picked.upsell };
  }

  const byScenarioZh = {
    dinner: {
      hook: noteClean || (isBtg
        ? '入口細緻平衡，最適合晚餐前菜時先點一杯帶出成晚用餐氣氛。'
        : '風味立體好襯餸，專為配搭今晚招牌主菜而揀嘅精選酒款。'),
      upsell: isBtg
        ? '客人睇餐牌時問：「今晚要唔要先飲杯開胃，再慢慢揀主菜？」'
        : '兩至四人晚餐枱：主動推介開一整支由前菜飲到主菜。',
    },
    lunch: {
      hook: noteClean || (isBtg
        ? '清爽俐落、唔會太重身，午市歎一杯輕鬆解膩最啱數。'
        : '果香輕盈順口，即使晏晝飲完返工都完全冇負擔。'),
      upsell: '客人落完午市餐：「要不要順手加杯清爽酒配埋個午餐？」',
    },
    clearance: {
      hook: noteClean || '店長重點推介！性價比極高而且存量有限，錯過今轉就冇。',
      upsell: stockQty > 0 && stockQty <= 6
        ? `全場只剩最後 ${stockStr} 支，介紹時順口提「飲完就斷貨」！`
        : '主打限時抵飲：「今日想飲好啲又抵玩，開呢支一定冇揀錯。」',
    },
    weekend: {
      hook: noteClean || '聚會氣氛擔當！果味討好易入口，成班朋友一齊乾杯最開心。',
      upsell: '三人以上或慶祝枱：「weekend 聚會，開一整支同枱 share 最啱數！」',
    },
  };
  const pickedZh = byScenarioZh[scenario] || byScenarioZh.dinner;
  return { hook: pickedZh.hook, pairing: pairingObj.zh, upsell_tip: pickedZh.upsell };
}

function wrapCanvasText(ctx, text, maxWidth, maxLines = 2) {
  const source = String(text || '').replace(/\r/g, '').split('\n');
  const lines = [];

  for (const para of source) {
    const trimmed = para.trim();
    if (!trimmed) continue;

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
    const fullLen = source.map((s) => s.trim()).join('').replace(/\s+/g, '').length;
    const usedLen = lines.join('').replace(/\s+/g, '').length;
    if (fullLen > usedLen + 1) {
      const last = lines[maxLines - 1];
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

function createGoldGradient(ctx, x1, y1, x2, y2) {
  const g = ctx.createLinearGradient(x1, y1, x2, y2);
  g.addColorStop(0, '#B98E38');
  g.addColorStop(0.28, '#F2D68B');
  g.addColorStop(0.55, '#D4AF37');
  g.addColorStop(0.82, '#F6E0A2');
  g.addColorStop(1, '#A47B2B');
  return g;
}

function drawDecoCorner(ctx, cx, cy, sx, sy, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(sx, sy);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.2;
  ctx.lineJoin = 'miter';

  ctx.beginPath();
  ctx.moveTo(0, 56);
  ctx.lineTo(0, 14);
  ctx.quadraticCurveTo(14, 14, 14, 0);
  ctx.lineTo(56, 0);
  ctx.stroke();

  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(10, 46);
  ctx.lineTo(10, 22);
  ctx.lineTo(22, 10);
  ctx.lineTo(46, 10);
  ctx.stroke();

  ctx.fillStyle = '#F2D68B';
  ctx.beginPath();
  ctx.moveTo(22, 17);
  ctx.lineTo(27, 22);
  ctx.lineTo(22, 27);
  ctx.lineTo(17, 22);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawSideMedallion(ctx, cx, cy, type, goldStroke) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 24, 0, Math.PI * 2);
  ctx.fillStyle = '#070D19';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = goldStroke;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 19, 0, Math.PI * 2);
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(242, 214, 139, 0.55)';
  ctx.stroke();

  ctx.strokeStyle = '#F2D68B';
  ctx.fillStyle = '#F2D68B';
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (type === 'glass') {
    ctx.beginPath();
    ctx.moveTo(cx - 7, cy - 11);
    ctx.lineTo(cx + 7, cy - 11);
    ctx.bezierCurveTo(cx + 8, cy - 2, cx + 5, cy + 2, cx, cy + 2);
    ctx.bezierCurveTo(cx - 5, cy + 2, cx - 8, cy - 2, cx - 7, cy - 11);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy + 2);
    ctx.lineTo(cx, cy + 11);
    ctx.moveTo(cx - 5, cy + 11);
    ctx.lineTo(cx + 5, cy + 11);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 5.5, cy - 4);
    ctx.lineTo(cx + 5.5, cy - 4);
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.65)';
    ctx.stroke();
  } else {
    const berries = [
      [-6, -3], [0, -3], [6, -3],
      [-4, 2.5], [2, 2.5], [6, 2.5],
      [-1, 8],
    ];
    ctx.lineWidth = 1.5;
    for (const [bx, by] of berries) {
      ctx.beginPath();
      ctx.arc(cx + bx * 0.9, cy + by, 2.7, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx, cy - 5.5);
    ctx.quadraticCurveTo(cx + 2, cy - 11, cx + 6, cy - 10);
    ctx.stroke();
  }

  ctx.restore();
}

function drawCrestEmblem(ctx, cx, cy, goldGrad) {
  ctx.save();
  ctx.strokeStyle = goldGrad;
  ctx.fillStyle = goldGrad;
  ctx.lineWidth = 1.9;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(cx, cy - 20);
  ctx.lineTo(cx + 15, cy - 14);
  ctx.lineTo(cx + 13, cy + 2);
  ctx.quadraticCurveTo(cx + 8, cy + 13, cx, cy + 17);
  ctx.quadraticCurveTo(cx - 8, cy + 13, cx - 13, cy + 2);
  ctx.lineTo(cx - 15, cy - 14);
  ctx.closePath();
  ctx.stroke();

  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx - 5, cy - 8);
  ctx.lineTo(cx + 5, cy - 8);
  ctx.bezierCurveTo(cx + 5, cy - 1, cx + 3, cy + 1, cx, cy + 1);
  ctx.bezierCurveTo(cx - 3, cy + 1, cx - 5, cy - 1, cx - 5, cy - 8);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx, cy + 1);
  ctx.lineTo(cx, cy + 8);
  ctx.moveTo(cx - 4, cy + 8);
  ctx.lineTo(cx + 4, cy + 8);
  ctx.stroke();

  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(dir, 1);
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(20, 4);
    ctx.bezierCurveTo(32, 10, 46, -12, 60, -2);
    ctx.bezierCurveTo(68, 3, 66, 12, 58, 12);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(22, -6);
    ctx.bezierCurveTo(34, -14, 48, -14, 56, -8);
    ctx.stroke();

    for (const [lx, ly, r] of [[32, -8, -0.5], [46, -10, 0.3], [70, -4, 0.6]]) {
      ctx.beginPath();
      ctx.ellipse(lx, ly, 4.5, 2.2, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore();
}

function drawSpeechIcon(ctx, cx, cy, r, fillColor, dotColor) {
  ctx.save();
  ctx.fillStyle = fillColor;
  ctx.beginPath();
  ctx.ellipse(cx, cy - 1, r, r * 0.78, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.45, cy + r * 0.5);
  ctx.lineTo(cx - r * 0.85, cy + r * 0.98);
  ctx.lineTo(cx + r * 0.08, cy + r * 0.65);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = dotColor;
  for (const dx of [-r * 0.4, 0, r * 0.4]) {
    ctx.beginPath();
    ctx.arc(cx + dx, cy - 1, r * 0.14, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPlateIcon(ctx, cx, cy, r, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.62, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.33, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.98, cy - r * 0.62);
  ctx.lineTo(cx - r * 0.98, cy + r * 0.62);
  ctx.moveTo(cx + r * 0.98, cy - r * 0.62);
  ctx.lineTo(cx + r * 0.98, cy + r * 0.62);
  ctx.stroke();
  ctx.restore();
}

function drawBoltIcon(ctx, cx, cy, h, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx + h * 0.14, cy - h * 0.55);
  ctx.lineTo(cx - h * 0.36, cy + h * 0.04);
  ctx.lineTo(cx - h * 0.02, cy + h * 0.04);
  ctx.lineTo(cx - h * 0.16, cy + h * 0.55);
  ctx.lineTo(cx + h * 0.38, cy - h * 0.06);
  ctx.lineTo(cx + h * 0.04, cy - h * 0.06);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawPinIcon(ctx, cx, cy, h, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy - h * 0.18, h * 0.34, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy + h * 0.1);
  ctx.lineTo(cx, cy + h * 0.58);
  ctx.stroke();
  ctx.restore();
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
  const [dateLabel, setDateLabel] = useState('');
  const wasOpenRef = useRef(false);

  useEffect(() => {
    setCardLang(lang === 'en' ? 'en' : 'zh');
  }, [lang, open]);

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
        const bottleMl = Number(w.bottle_ml || 0);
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
          bottle_ml: bottleMl > 0 ? Math.round(bottleMl) : 0,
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

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setAiBriefing(null);
      setFeedback('');
      setSelectedIds(candidates.slice(0, 3).map((c) => c.wine_id));
    }
    wasOpenRef.current = open;
  }, [open, candidates]);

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

  const restaurantName = workspace?.restaurant_name || 'Somm Jr.';
  const activeHeadline = aiBriefing?.headline || getDefaultHeadline(scenario, cardLang);
  const activeOpening = aiBriefing?.opening_line || getDefaultOpening(scenario, cardLang);
  const activeReminder = aiBriefing?.team_reminder || getDefaultReminder(scenario, cardLang);

  const whatsappText = useMemo(() => {
    const displayDate = dateLabel ? `（${dateLabel}）` : '';
    const displayDateEn = dateLabel ? ` (${dateLabel})` : '';
    const header =
      cardLang === 'en'
        ? `🍷 ${restaurantName} | ${activeHeadline}${displayDateEn}`
        : `🍷 ${restaurantName}｜${activeHeadline}${displayDate}`;
    const introPrefix = cardLang === 'en' ? 'Shift Focus: ' : '開檔重點：';
    const intro = customNote.trim()
      ? `${introPrefix}${activeOpening}\n${cardLang === 'en' ? 'Note' : '店長備註'}：${customNote.trim()}`
      : `${introPrefix}${activeOpening}`;

    const blocks = selectedWines.map((item, idx) => {
      const pitch = aiPitchMap.get(item.wine_id) || buildFallbackPitch(item, cardLang, scenario);
      const tagText = TAG_META[item.primaryTag]?.[cardLang] || '';
      const mlText = item.bottle_ml > 0 ? `${item.bottle_ml}ml · ` : '';
      const priceText =
        item.menu_price > 0
          ? `${cardLang === 'en' ? 'Bottle ' : '支裝 '}HK$${Math.round(item.menu_price).toLocaleString()}`
          : cardLang === 'en'
            ? 'Price TBC'
            : '待定價';
      const stockText =
        cardLang === 'en'
          ? `${fmtQty(item.current_stock)} btl`
          : `剩 ${fmtQty(item.current_stock)} 支`;
      const gpLine = showInternalGp && item.gp_percent !== null ? ` | GP ${item.gp_percent}%` : '';

      return [
        `${idx + 1}. ${item.wine_name} ${item.vintage} [${tagText}]`,
        `   ${mlText}${stockText} | ${priceText}${gpLine}`,
        `   💬 ${pitch.hook}`,
        `   🍽 ${pitch.pairing}`,
        `   ⚡ ${pitch.upsell_tip}`,
      ].join('\n');
    });

    const remLabel = cardLang === 'en' ? 'Reminder: ' : '樓面提醒：';
    return [header, '', intro, '', ...blocks.map((b) => b + '\n'), `📌 ${remLabel}${activeReminder}`]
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
      flashMsg(
        err?.message ||
          (cardLang === 'en' ? 'AI unavailable, using instant card' : 'AI 暫時未能連線，請用即時版')
      );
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

      const exportDate = dateLabel || new Date().toISOString().slice(0, 10);
      const W = 1080;
      const H = 1350;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');

      const sansFont = '"PingFang HK", "Noto Sans TC", "Microsoft JhengHei", "Hiragino Sans GB", system-ui, sans-serif';
      const serifFont = '"Georgia", "Times New Roman", "Noto Serif TC", serif';

      // 1) Obsidian midnight navy backdrop + warm gold top halo
      const bgGrad = ctx.createLinearGradient(0, 0, W, H);
      bgGrad.addColorStop(0, '#070C18');
      bgGrad.addColorStop(0.5, '#0C1628');
      bgGrad.addColorStop(1, '#060A14');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      const halo = ctx.createRadialGradient(W / 2, 130, 30, W / 2, 160, 560);
      halo.addColorStop(0, 'rgba(212, 175, 55, 0.14)');
      halo.addColorStop(0.6, 'rgba(212, 175, 55, 0.03)');
      halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, W, H);

      // 2) Art-Deco double gold frame + stepped corners + side medallions
      const goldGrad = createGoldGradient(ctx, 40, 40, W - 40, H - 40);
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.58)';
      ctx.lineWidth = 2.2;
      drawRoundedRect(ctx, 30, 30, W - 60, H - 60, 12);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(212, 175, 55, 0.34)';
      ctx.lineWidth = 1.4;
      drawRoundedRect(ctx, 46, 46, W - 92, H - 92, 6);
      ctx.stroke();

      drawDecoCorner(ctx, 28, 28, 1, 1, goldGrad);
      drawDecoCorner(ctx, W - 28, 28, -1, 1, goldGrad);
      drawDecoCorner(ctx, 28, H - 28, 1, -1, goldGrad);
      drawDecoCorner(ctx, W - 28, H - 28, -1, -1, goldGrad);

      drawSideMedallion(ctx, 36, H / 2 - 4, 'glass', goldGrad);
      drawSideMedallion(ctx, W - 36, H / 2 - 4, 'grape', goldGrad);

      const padX = 96;
      const contentW = W - padX * 2;

      // 3) Top brand crest & flanking header bar
      drawCrestEmblem(ctx, W / 2, 68, goldGrad);

      ctx.textAlign = 'center';
      ctx.fillStyle = createGoldGradient(ctx, W / 2 - 140, 96, W / 2 + 140, 134);
      ctx.font = `700 40px ${serifFont}`;
      ctx.fillText('SOMM JR.', W / 2, 126);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#E5DEC9';
      ctx.font = `600 18px ${sansFont}`;
      const leftMeta =
        restaurantName && restaurantName !== 'Somm Jr.'
          ? restaurantName.toUpperCase().slice(0, 20)
          : 'DAILY BRIEFING CARD';
      ctx.fillText(leftMeta, padX, 118);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#F2D68B';
      ctx.font = `600 18px ${sansFont}`;
      ctx.fillText(`${exportDate}  |  ${getScenarioTagEn(scenario)}`, W - padX, 118);
      ctx.textAlign = 'left';

      ctx.strokeStyle = 'rgba(212, 175, 55, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(padX, 132);
      ctx.lineTo(W / 2 - 138, 132);
      ctx.moveTo(W / 2 + 138, 132);
      ctx.lineTo(W - padX, 132);
      ctx.stroke();

      // 4) Main title & uppercase subtitle
      ctx.textAlign = 'center';
      ctx.fillStyle = createGoldGradient(ctx, 220, 158, W - 220, 218);
      ctx.font = `800 ${cardLang === 'en' ? 46 : 54}px ${sansFont}`;
      const titleLine = wrapCanvasText(ctx, activeHeadline, contentW, 1)[0] || activeHeadline;
      ctx.fillText(titleLine, W / 2, 206);

      ctx.fillStyle = '#E2E8F0';
      ctx.font = `500 20px ${sansFont}`;
      ctx.fillText('DAILY SOMM PITCH CARD  ·  FLOOR TEAM BRIEFING', W / 2, 244);
      ctx.textAlign = 'left';

      // 5) Opening focus banner pill
      const bannerY = 272;
      const bannerH = 62;
      drawRoundedRect(ctx, padX, bannerY, contentW, bannerH, 16);
      ctx.fillStyle = 'rgba(212, 175, 55, 0.11)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      drawSpeechIcon(ctx, padX + 34, bannerY + bannerH / 2 + 1, 13, '#F2D68B', '#0C1628');
      const bannerPrefix = cardLang === 'en' ? 'Focus: ' : '開檔重點：';
      const bannerText = customNote.trim()
        ? `${bannerPrefix}${activeOpening}（${customNote.trim()}）`
        : `${bannerPrefix}${activeOpening}`;
      ctx.fillStyle = '#F6E6B8';
      ctx.font = `600 21px ${sansFont}`;
      const bLines = wrapCanvasText(ctx, bannerText, contentW - 84, 2);
      if (bLines.length === 1) {
        ctx.fillText(bLines[0], padX + 60, bannerY + 39);
      } else {
        ctx.font = `600 18px ${sansFont}`;
        ctx.fillText(bLines[0], padX + 60, bannerY + 28);
        ctx.fillText(bLines[1], padX + 60, bannerY + 50);
      }

      // 6) Dynamic floating-badge wine cards (1..6 wines)
      const count = selectedWines.length;
      const cardsStartY = 376;
      const footerLineY = 1252;
      const availH = footerLineY - 26 - cardsStartY;

      const gap = count <= 2 ? 46 : count === 3 ? 40 : count === 4 ? 30 : count === 5 ? 24 : 20;
      const rawCardH = Math.floor((availH - gap * (count - 1)) / count);
      const cardH = Math.min(262, rawCardH);
      const totalStackH = cardH * count + gap * (count - 1);
      let y = count <= 2 ? cardsStartY + Math.floor((availH - totalStackH) / 2) : cardsStartY;

      const isSpacious = cardH >= 220;
      const isMedium = cardH >= 165 && cardH < 220;

      for (let i = 0; i < count; i++) {
        const item = selectedWines[i];
        const pitch = aiPitchMap.get(item.wine_id) || buildFallbackPitch(item, cardLang, scenario);
        const tagCfg = TAG_META[item.primaryTag] || TAG_META.STOCK;
        const tagText = tagCfg[cardLang] || tagCfg.zh;

        drawRoundedRect(ctx, padX, y, contentW, cardH, 18);
        const cardFill = ctx.createLinearGradient(padX, y, padX, y + cardH);
        cardFill.addColorStop(0, 'rgba(15, 28, 52, 0.94)');
        cardFill.addColorStop(1, 'rgba(9, 17, 34, 0.96)');
        ctx.fillStyle = cardFill;
        ctx.fill();
        ctx.strokeStyle = tagCfg.cardBorder;
        ctx.lineWidth = 2;
        ctx.stroke();

        const pillFontSize = isSpacious ? 19 : isMedium ? 16 : 14;
        const pillH = isSpacious ? 36 : isMedium ? 30 : 25;
        ctx.font = `700 ${pillFontSize}px ${sansFont}`;
        const pillW = Math.ceil(ctx.measureText(tagText).width) + 34;
        const pillX = padX + 26;
        const pillY = y - pillH / 2;

        drawRoundedRect(ctx, pillX, pillY, pillW, pillH, pillH / 2);
        ctx.fillStyle = '#0A1324';
        ctx.fill();
        ctx.strokeStyle = tagCfg.stroke;
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.fillStyle = tagCfg.text;
        ctx.textAlign = 'center';
        ctx.fillText(tagText, pillX + pillW / 2, pillY + pillH / 2 + pillFontSize * 0.36);
        ctx.textAlign = 'left';

        const innerX = padX + 34;
        const innerW = contentW - 68;

        let titleReserveW = 0;
        if (showInternalGp && item.gp_percent !== null) {
          const gpLabel = `GP ${item.gp_percent}%`;
          ctx.font = `700 ${isSpacious ? 18 : 15}px ${sansFont}`;
          const gpW = Math.ceil(ctx.measureText(gpLabel).width) + 20;
          const gpH = isSpacious ? 30 : 24;
          const gpX = padX + contentW - 28 - gpW;
          const gpY = y + (isSpacious ? 28 : 16);
          drawRoundedRect(ctx, gpX, gpY, gpW, gpH, 8);
          ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(52, 211, 153, 0.6)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.fillStyle = '#A7F3D0';
          ctx.textAlign = 'center';
          ctx.fillText(gpLabel, gpX + gpW / 2, gpY + gpH / 2 + (isSpacious ? 6 : 5));
          ctx.textAlign = 'left';
          titleReserveW = gpW + 16;
        }

        const specsParts = [];
        if (item.bottle_ml > 0) specsParts.push(`${item.bottle_ml}ml`);
        specsParts.push(cardLang === 'en' ? `${fmtQty(item.current_stock)} btl` : `剩 ${fmtQty(item.current_stock)} 支`);
        const pricePart =
          item.menu_price > 0
            ? `${cardLang === 'en' ? 'Bottle ' : '支裝 '}HK$${Math.round(item.menu_price).toLocaleString()}`
            : cardLang === 'en'
              ? 'Price TBC'
              : '待定價';
        const specsStr = `${specsParts.join(' · ')}  |  ${pricePart}`;

        if (isSpacious) {
          ctx.fillStyle = '#FFFFFF';
          ctx.font = `700 32px ${sansFont}`;
          const tLine = wrapCanvasText(ctx, `${item.wine_name} ${item.vintage}`, innerW - titleReserveW, 1)[0];
          ctx.fillText(tLine || item.wine_name, innerX, y + 66);

          ctx.fillStyle = '#CBD5E1';
          ctx.font = `500 21px ${sansFont}`;
          ctx.fillText(specsStr, innerX, y + 102);

          drawSpeechIcon(ctx, innerX + 11, y + 139, 10, '#E2E8F0', '#0D1830');
          ctx.fillStyle = '#F1F5F9';
          ctx.font = `500 21px ${sansFont}`;
          const hLines = wrapCanvasText(ctx, pitch.hook, innerW - 34, 2);
          ctx.fillText(hLines[0] || '', innerX + 30, y + 146);
          const offset2 = hLines.length > 1 ? 28 : 0;
          if (hLines.length > 1) {
            ctx.fillText(hLines[1], innerX + 30, y + 174);
          }

          const pairY = y + 183 + offset2 * 0.45;
          drawPlateIcon(ctx, innerX + 11, pairY - 6, 11, '#E2E8F0');
          ctx.fillStyle = '#E2E8F0';
          ctx.font = `500 20px ${sansFont}`;
          const pLine = wrapCanvasText(ctx, pitch.pairing, innerW - 34, 1)[0];
          ctx.fillText(pLine || '', innerX + 30, pairY);

          const tipY = y + Math.min(cardH - 22, 222 + offset2 * 0.3);
          drawBoltIcon(ctx, innerX + 11, tipY - 7, 20, '#F5C451');
          ctx.fillStyle = '#F6E2A3';
          ctx.font = `600 20px ${sansFont}`;
          const uLine = wrapCanvasText(ctx, pitch.upsell_tip, innerW - 34, 1)[0];
          ctx.fillText(uLine || '', innerX + 30, tipY);
        } else if (isMedium) {
          ctx.fillStyle = '#FFFFFF';
          ctx.font = `700 25px ${sansFont}`;
          const tLine = wrapCanvasText(ctx, `${item.wine_name} ${item.vintage}`, innerW - titleReserveW, 1)[0];
          ctx.fillText(tLine || item.wine_name, innerX, y + 48);

          ctx.fillStyle = '#CBD5E1';
          ctx.font = `500 17px ${sansFont}`;
          ctx.fillText(specsStr, innerX, y + 75);

          drawSpeechIcon(ctx, innerX + 9, y + 104, 8, '#E2E8F0', '#0D1830');
          ctx.fillStyle = '#F1F5F9';
          ctx.font = `500 18px ${sansFont}`;
          ctx.fillText(wrapCanvasText(ctx, pitch.hook, innerW - 28, 1)[0] || '', innerX + 26, y + 110);

          drawPlateIcon(ctx, innerX + 9, y + 132, 9, '#E2E8F0');
          ctx.fillStyle = '#E2E8F0';
          ctx.font = `500 17px ${sansFont}`;
          ctx.fillText(wrapCanvasText(ctx, pitch.pairing, innerW - 28, 1)[0] || '', innerX + 26, y + 138);

          drawBoltIcon(ctx, innerX + 9, y + 160, 17, '#F5C451');
          ctx.fillStyle = '#F6E2A3';
          ctx.font = `600 17px ${sansFont}`;
          ctx.fillText(wrapCanvasText(ctx, pitch.upsell_tip, innerW - 28, 1)[0] || '', innerX + 26, y + 166);
        } else {
          ctx.fillStyle = '#FFFFFF';
          ctx.font = `700 ${cardH < 135 ? 20 : 22}px ${sansFont}`;
          const tLine = wrapCanvasText(ctx, `${item.wine_name} ${item.vintage}`, innerW - titleReserveW, 1)[0];
          ctx.fillText(tLine || item.wine_name, innerX, y + (cardH < 135 ? 36 : 42));

          ctx.fillStyle = '#CBD5E1';
          ctx.font = `500 ${cardH < 135 ? 15 : 16}px ${sansFont}`;
          ctx.fillText(specsStr, innerX, y + (cardH < 135 ? 59 : 66));

          drawSpeechIcon(ctx, innerX + 8, y + (cardH < 135 ? 79 : 90), 7, '#E2E8F0', '#0D1830');
          ctx.fillStyle = '#F1F5F9';
          ctx.font = `500 ${cardH < 135 ? 15 : 16}px ${sansFont}`;
          ctx.fillText(wrapCanvasText(ctx, pitch.hook, innerW - 24, 1)[0] || '', innerX + 22, y + (cardH < 135 ? 84 : 95));

          drawBoltIcon(ctx, innerX + 8, y + (cardH < 135 ? 103 : 119), 14, '#F5C451');
          ctx.fillStyle = '#F6E2A3';
          ctx.font = `500 ${cardH < 135 ? 14 : 15}px ${sansFont}`;
          const merged = `${pitch.pairing}  ·  ${pitch.upsell_tip}`;
          ctx.fillText(wrapCanvasText(ctx, merged, innerW - 24, 1)[0] || '', innerX + 22, y + (cardH < 135 ? 108 : 124));
        }

        y += cardH + gap;
      }

      // 7) Footer hairline + reminder + brand credit
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.50)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(padX, footerLineY);
      ctx.lineTo(W - padX, footerLineY);
      ctx.stroke();

      drawPinIcon(ctx, padX + 10, footerLineY + 26, 18, '#FB7185');
      ctx.fillStyle = '#E2E8F0';
      ctx.font = `500 18px ${sansFont}`;
      const remPrefix = cardLang === 'en' ? 'Reminder: ' : '樓面提醒：';
      const remLine = wrapCanvasText(ctx, `${remPrefix}${activeReminder}`, contentW - 350, 1)[0];
      ctx.fillText(remLine || activeReminder, padX + 26, footerLineY + 32);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#F2D68B';
      ctx.font = `600 18px ${sansFont}`;
      ctx.fillText(
        cardLang === 'en' ? 'SOMM JR. 2.0 · SOMMELIER COPILOT' : 'SOMM JR. 2.0 · 品酒師銷售賦能助手',
        W - padX - 24,
        footerLineY + 32
      );
      ctx.textAlign = 'left';

      ctx.strokeStyle = '#F2D68B';
      ctx.lineWidth = 1.4;
      const gx = W - padX - 8;
      const gy = footerLineY + 24;
      ctx.beginPath();
      ctx.moveTo(gx - 5, gy - 8);
      ctx.lineTo(gx + 5, gy - 8);
      ctx.bezierCurveTo(gx + 5, gy - 1, gx + 3, gy + 1, gx, gy + 1);
      ctx.bezierCurveTo(gx - 3, gy + 1, gx - 5, gy - 1, gx - 5, gy - 8);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(gx, gy + 1);
      ctx.lineTo(gx, gy + 8);
      ctx.moveTo(gx - 4, gy + 8);
      ctx.lineTo(gx + 4, gy + 8);
      ctx.stroke();

      const safeName = restaurantName.replace(/[^a-zA-Z0-9\u4e00-\u9fff_-]/g, '_').slice(0, 24) || 'somm';
      canvas.toBlob((blob) => {
        if (!blob) {
          flashMsg('圖片匯出失敗');
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${safeName}_pitch_card_${exportDate}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        flashMsg(cardLang === 'en' ? 'Downloaded black & gold PNG card' : '已下載黑金視覺推銷卡 PNG');
      }, 'image/png');
    } catch (err) {
      flashMsg(err?.message || '產生圖片失敗');
    }
  }

  if (!open) return null;

  return (
    <>
      <GoldBottleLoader show={aiLoading} message={cardLang === 'en' ? 'Polishing talking points…' : 'AI 潤飾推銷話術中…'} />
      <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[#091121] border border-[#D4AF37]/45 shadow-2xl p-4 space-y-3 text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 border-b border-[#D4AF37]/25 pb-2.5">
          <div>
            <p className="text-[10px] font-bold tracking-widest text-[#D4AF37] uppercase">
              SOMM JR. · BLACK & GOLD BRIEFING
            </p>
            <h2 className="text-base font-bold text-[#F6E2A3]">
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
              className="px-2 py-1 rounded-lg bg-[#070C18] border border-[#D4AF37]/40 text-[10px] font-semibold text-[#F2D68B] hover:border-[#F2D68B]"
            >
              {cardLang === 'zh' ? '繁 / EN' : 'EN / 繁'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-2 py-1 rounded-lg bg-[#070C18] border border-[#253C73] text-[11px] text-slate-300 hover:text-white"
            >
              ✕
            </button>
          </div>
        </div>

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
                    ? 'bg-[#D4AF37]/20 border-[#D4AF37]/75 text-[#F6E2A3]'
                    : 'bg-[#070C18] border-[#1E3361] text-slate-300 hover:border-[#D4AF37]/45'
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
              className="px-2 py-1 rounded-lg bg-rose-500/15 border border-rose-400/45 text-rose-200 font-semibold hover:bg-rose-500/25"
            >
              {cardLang === 'en' ? 'Push Slow' : '快選 Promo/滯銷'}
            </button>
            <button
              type="button"
              onClick={() => applyQuickPreset('btg')}
              className="px-2 py-1 rounded-lg bg-sky-500/15 border border-sky-400/45 text-sky-200 font-semibold hover:bg-sky-500/25"
            >
              BTG
            </button>
          </div>
        </div>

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
          className="w-full rounded-xl bg-[#070C18] border border-[#1E3361] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#D4AF37]/65"
        />

        <div className="rounded-xl bg-[#070C18]/85 border border-[#1E3361] p-2.5 space-y-2">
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
                      ? 'bg-[#D4AF37]/20 border-[#D4AF37]/65 text-[#F6E2A3]'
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
            <div className="max-h-36 overflow-y-auto divide-y divide-[#1E3361]/70 pr-1">
              {filteredCandidates.map((item) => {
                const checked = selectedIds.includes(item.wine_id);
                const meta = TAG_META[item.primaryTag] || TAG_META.STOCK;
                const badgeLabel = cardLang === 'en' ? meta.shortEn : meta.shortZh;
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
                    <span className={`shrink-0 px-1.5 py-0.5 rounded border text-[9px] font-semibold bg-[#0A1324] ${meta.cls}`}>
                      {badgeLabel}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        {/* Black & Gold Art-Deco Live Preview */}
        <div className="relative rounded-2xl bg-gradient-to-b from-[#070C18] via-[#0C1628] to-[#060A14] border border-[#D4AF37]/60 p-1.5 shadow-inner">
          <div className="rounded-xl border border-[#D4AF37]/35 px-3 py-3.5 space-y-3">
            <div className="flex items-end justify-between gap-2 border-b border-[#D4AF37]/35 pb-2">
              <span className="text-[8px] font-semibold tracking-widest text-[#E5DEC9] uppercase truncate max-w-[30%]">
                {restaurantName !== 'Somm Jr.' ? restaurantName : 'DAILY BRIEFING'}
              </span>
              <span className="text-sm font-serif font-bold tracking-wider text-[#F2D68B] leading-none shrink-0">
                SOMM JR.
              </span>
              <span className="text-[8px] font-semibold tracking-wider text-[#F2D68B] uppercase text-right max-w-[36%] truncate">
                {dateLabel}
              </span>
            </div>

            <div className="text-center space-y-0.5">
              <h3 className="text-base font-extrabold tracking-wide bg-gradient-to-r from-[#C89B3C] via-[#F6E2A3] to-[#C89B3C] bg-clip-text text-transparent">
                {activeHeadline}
              </h3>
              <p className="text-[8px] tracking-[0.18em] text-slate-300 uppercase">
                DAILY SOMM PITCH CARD · FLOOR TEAM BRIEFING
              </p>
            </div>

            <div className="rounded-xl bg-[#D4AF37]/10 border border-[#D4AF37]/50 px-2.5 py-2 flex items-start justify-between gap-2">
              <p className="text-[10px] font-medium text-[#F6E6B8] leading-snug">
                💬 <span className="font-bold">{cardLang === 'en' ? 'Focus: ' : '開檔重點：'}</span>
                {activeOpening}
              </p>
              <label className="inline-flex items-center gap-1 text-[9px] text-slate-300 cursor-pointer shrink-0 pt-0.5">
                <input
                  type="checkbox"
                  checked={showInternalGp}
                  onChange={(e) => setShowInternalGp(e.target.checked)}
                  className="accent-[#D4AF37]"
                />
                GP%
              </label>
            </div>

            {selectedWines.length === 0 ? (
              <p className="text-center text-[11px] text-slate-400 py-5">
                {cardLang === 'en' ? 'Pick at least 1 wine above.' : '請喺上面揀選至少 1 款推銷酒。'}
              </p>
            ) : (
              <div className="space-y-4 pt-2">
                {selectedWines.map((item) => {
                  const pitch = aiPitchMap.get(item.wine_id) || buildFallbackPitch(item, cardLang, scenario);
                  const meta = TAG_META[item.primaryTag] || TAG_META.STOCK;
                  const specs = [
                    item.bottle_ml > 0 ? `${item.bottle_ml}ml` : '',
                    cardLang === 'en' ? `${fmtQty(item.current_stock)} btl` : `剩 ${fmtQty(item.current_stock)} 支`,
                  ]
                    .filter(Boolean)
                    .join(' · ');
                  const priceLabel =
                    item.menu_price > 0
                      ? `${cardLang === 'en' ? 'Bottle ' : '支裝 '}HK$${Math.round(item.menu_price).toLocaleString()}`
                      : cardLang === 'en'
                        ? 'Price TBC'
                        : '待定價';

                  return (
                    <div
                      key={item.wine_id}
                      className="relative rounded-xl bg-gradient-to-b from-[#0F1C34]/95 to-[#091122]/95 border border-[#D4AF37]/60 px-3 pt-4 pb-2.5 space-y-1 text-[10px]"
                    >
                      <span
                        className={`absolute -top-2.5 left-3 px-2.5 py-0.5 rounded-full bg-[#0A1324] border text-[9px] font-bold tracking-wide ${meta.cls}`}
                      >
                        {meta[cardLang]}
                      </span>

                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-bold text-white leading-snug">
                          {item.wine_name} {item.vintage}
                        </p>
                        {showInternalGp && item.gp_percent !== null && (
                          <span className="shrink-0 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/50 text-[9px] font-bold text-emerald-200 tabular-nums">
                            GP {item.gp_percent}%
                          </span>
                        )}
                      </div>

                      <p className="text-[10px] text-slate-300 tabular-nums">
                        {specs} <span className="text-[#D4AF37]/70 px-1">|</span> {priceLabel}
                      </p>

                      <p className="text-slate-100 leading-relaxed pt-0.5">💬 {pitch.hook}</p>
                      <p className="text-slate-200">🍽 {pitch.pairing}</p>
                      <p className="text-[#F6E2A3] font-medium">⚡ {pitch.upsell_tip}</p>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 border-t border-[#D4AF37]/40 pt-2 text-[9px]">
              <span className="text-slate-200 truncate">
                📌 {cardLang === 'en' ? 'Reminder: ' : '樓面提醒：'}
                {activeReminder}
              </span>
              <span className="text-[#F2D68B] font-semibold shrink-0">SOMM JR. 2.0</span>
            </div>
          </div>
        </div>

        {feedback && (
          <div className="rounded-lg bg-emerald-500/15 border border-emerald-400/40 px-3 py-1.5 text-[11px] text-emerald-200 text-center">
            {feedback}
          </div>
        )}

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
            className="px-2.5 py-2 rounded-xl bg-[#D4AF37] text-[#070C18] text-[11px] font-bold hover:bg-[#F2D68B] disabled:opacity-40 transition"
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
            className="px-2.5 py-2 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/65 text-[11px] font-bold text-[#F6E2A3] hover:bg-[#D4AF37]/25 disabled:opacity-40 transition"
          >
            {cardLang === 'en' ? 'Save PNG' : '下載黑金卡 PNG'}
          </button>
        </div>
      </div>
    </div>
    </>
  );
}
