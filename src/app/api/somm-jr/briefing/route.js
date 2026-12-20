import { NextResponse } from 'next/server';

const PRIMARY_MODEL =
  process.env.OPENROUTER_BRIEFING_MODEL ||
  process.env.OPENROUTER_OCR_MODEL ||
  'google/gemini-3.5-flash-lite';
const FALLBACK_MODEL =
  process.env.OPENROUTER_BRIEFING_FALLBACK_MODEL ||
  process.env.OPENROUTER_OCR_FALLBACK_MODEL ||
  'google/gemini-3.8-flash';

function extractJson(text = '') {
  const cleaned = String(text || '')
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}

async function callOpenRouter({ apiKey, model, prompt, useReasoning = true }) {
  const payload = {
    model,
    temperature: 0.45,
    max_tokens: 1800,
    response_format: { type: 'json_object' },
    messages: [{ role: 'user', content: prompt }],
  };
  if (useReasoning) {
    payload.reasoning = { effort: 'low' };
  }

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://somm-jr.vercel.app',
      'X-Title': 'Somm Jr. Daily Briefing',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`OpenRouter ${res.status}: ${errText.slice(0, 240)}`);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  const text = Array.isArray(content)
    ? content.map((c) => (typeof c === 'string' ? c : c?.text || '')).join('\n')
    : String(content || '');
  const parsed = extractJson(text);
  if (!parsed) {
    throw new Error('AI 未能回傳有效 JSON');
  }
  return parsed;
}

const SCENARIO_LABELS = {
  dinner: { zh: '晚餐開檔重點', en: 'Dinner Pre-Shift Focus' },
  lunch: { zh: '午市輕鬆飲', en: 'Lunch Easy-Pour Picks' },
  clearance: { zh: '清尾／去貨促銷', en: 'Clearance & Stock-Push Focus' },
  weekend: { zh: '週末慶祝升賣', en: 'Weekend Celebration Upsell' },
};

export async function POST(request) {
  try {
    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: '未設定 OPENROUTER_API_KEY，仍可直接使用即時版推銷卡。' },
        { status: 500 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const restaurantName = String(body.restaurantName || '本餐廳').trim().slice(0, 80);
    const lang = body.lang === 'en' ? 'en' : 'zh';
    const scenario = SCENARIO_LABELS[body.scenario] ? body.scenario : 'dinner';
    const customNote = String(body.customNote || '').trim().slice(0, 300);
    const rawWines = Array.isArray(body.wines) ? body.wines.slice(0, 6) : [];

    if (rawWines.length === 0) {
      return NextResponse.json({ error: '請先揀選至少 1 款推銷酒' }, { status: 400 });
    }

    const sanitizedWines = rawWines.map((w) => ({
      wine_id: String(w?.wine_id || w?.id || ''),
      wine_name: String(w?.wine_name || '').trim(),
      vintage: String(w?.vintage || 'NV').trim() || 'NV',
      category: String(w?.category || 'Wine').trim(),
      sale_status: String(w?.sale_status || 'Active').trim(),
      current_stock: Number(w?.current_stock || 0),
      menu_price: Number(w?.menu_price || 0),
      tag: String(w?.tag || '').trim(),
      notes: String(w?.notes || '').trim().slice(0, 200),
    })).filter((w) => w.wine_name);

    if (sanitizedWines.length === 0) {
      return NextResponse.json({ error: '酒款資料不完整' }, { status: 400 });
    }

    const scenarioText = SCENARIO_LABELS[scenario][lang];
    const prompt =
      lang === 'en'
        ? `You are an experienced Hong Kong restaurant Head Sommelier preparing a 10-second pre-shift briefing for floor staff at "${restaurantName}".
Scenario: ${scenarioText}
Manager note: ${customNote || 'None'}

Selected wines (STRICTLY preserve exact wine_name, vintage, current_stock, and menu_price; do NOT invent prices, discounts, scores, or unreleased vintages; do NOT reveal cost price or GP%):
${JSON.stringify(sanitizedWines, null, 2)}

Return ONLY valid JSON matching this schema:
{
  "headline": "Short punchy shift title (<= 10 words)",
  "opening_line": "1 crisp motivational sentence for the pre-shift huddle",
  "pitches": [
    {
      "wine_id": "exact wine_id from input",
      "hook": "1 vivid customer-facing sentence (max 22 words)",
      "pairing": "Short food pairing idea suitable for the wine style",
      "upsell_tip": "1 quick floor-staff action tip (e.g. offer with starter, table sharing, BTG)"
    }
  ],
  "team_reminder": "1 brief closing reminder for tonight's service"
}`
        : `你係香港餐廳嘅資深首席品酒師（Head Sommelier），正為「${restaurantName}」準備一份開檔前 10 秒睇得明嘅樓面推銷卡。
情境：${scenarioText}
店長備註：${customNote || '無'}

已揀選酒款（嚴格保留原有 wine_id、酒名、年份、庫存與售價；唔可以虛構折扣、評分或未確認產區細節；唔可以寫成本價或 GP%）：
${JSON.stringify(sanitizedWines, null, 2)}

請以自然、貼地、唔浮誇嘅香港廣東話（混合常用酒類英文名詞，方便樓面即學即講）只回傳有效 JSON，格式如下：
{
  "headline": "簡短有力嘅今日推銷卡標題（12 字內）",
  "opening_line": "一句開檔前激勵樓面嘅開場話",
  "pitches": [
    {
      "wine_id": "完全對應輸入嘅 wine_id",
      "hook": "一句向客人推介嘅順口賣點（30 字內）",
      "pairing": "簡短配餐方向（例如海鮮／烤肉／芝士拼盤等常見方向）",
      "upsell_tip": "一句樓面實戰提示（例如建議前菜搭杯賣、幾人分享開支裝等）"
    }
  ],
  "team_reminder": "一句簡短開檔提醒"
}`;

    let result = null;
    let modelUsed = PRIMARY_MODEL;
    try {
      result = await callOpenRouter({ apiKey, model: PRIMARY_MODEL, prompt, useReasoning: true });
    } catch (firstErr) {
      console.warn('briefing primary model failed, trying fallback:', firstErr?.message);
      modelUsed = FALLBACK_MODEL;
      result = await callOpenRouter({ apiKey, model: FALLBACK_MODEL, prompt, useReasoning: false });
    }

    const validIds = new Set(sanitizedWines.map((w) => w.wine_id));
    const pitches = Array.isArray(result.pitches)
      ? result.pitches
          .filter((p) => p && validIds.has(String(p.wine_id || '')))
          .map((p) => ({
            wine_id: String(p.wine_id),
            hook: String(p.hook || '').trim(),
            pairing: String(p.pairing || '').trim(),
            upsell_tip: String(p.upsell_tip || '').trim(),
          }))
      : [];

    return NextResponse.json({
      ok: true,
      modelUsed,
      headline: String(result.headline || '').trim(),
      opening_line: String(result.opening_line || '').trim(),
      pitches,
      team_reminder: String(result.team_reminder || '').trim(),
    });
  } catch (err) {
    console.error('POST /api/somm-jr/briefing error:', err);
    return NextResponse.json(
      { error: err?.message || 'AI 潤飾話術失敗，可直接使用即時版推銷卡。' },
      { status: 500 }
    );
  }
}
