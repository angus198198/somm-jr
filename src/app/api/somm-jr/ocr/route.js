import { NextResponse } from 'next/server';

const PRIMARY_MODEL = process.env.OPENROUTER_OCR_MODEL || 'google/gemini-3.5-flash-lite';
const FALLBACK_MODEL = process.env.OPENROUTER_OCR_FALLBACK_MODEL || 'google/gemini-3.8-flash';

function extractJson(text = '') {
  const cleaned = text.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}

function normalizeItems(rawItems) {
  if (!Array.isArray(rawItems)) return [];
  return rawItems
    .map((item) => ({
      wine_name: String(item?.wine_name || '').trim(),
      vintage: String(item?.vintage || 'NV').trim() || 'NV',
      bottle_qty: Math.max(1, Math.round(Number(item?.bottle_qty || 1))),
      unit_cost: Math.max(0, Number(item?.unit_cost || 0)),
    }))
    .filter((item) => item.wine_name);
}

async function callOpenRouter({ apiKey, model, prompt, dataUrl }) {
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://somm-jr.vercel.app',
      'X-Title': 'Somm Jr. Invoice OCR',
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      max_tokens: 2048,
      reasoning: { effort: 'none' },
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            {
              type: 'image_url',
              image_url: { url: dataUrl },
            },
          ],
        },
      ],
    }),
  });

  const json = await res.json();
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      error: json?.error?.message || 'OpenRouter OCR request failed',
      detail: json?.error || null,
      model,
    };
  }

  const choice = json?.choices?.[0];
  const finishReason = choice?.finish_reason || null;
  const rawText = choice?.message?.content || '';
  const textStr = typeof rawText === 'string' ? rawText : JSON.stringify(rawText);
  const parsed = extractJson(textStr);

  if (!parsed) {
    return {
      ok: false,
      status: 422,
      error:
        finishReason === 'length'
          ? 'OCR output truncated (max_tokens reached)'
          : 'Could not parse structured JSON from OCR output',
      finishReason,
      rawText: textStr.slice(0, 500),
      model,
    };
  }

  const items = normalizeItems(parsed.items);
  return {
    ok: true,
    invoice_number: parsed.invoice_number ? String(parsed.invoice_number).trim() : null,
    supplier_name: parsed.supplier_name ? String(parsed.supplier_name).trim() : null,
    items,
    finishReason,
    model,
  };
}

export async function POST(request) {
  try {
    const apiKey = process.env.OPENROUTER_API_KEY || '';
    if (!apiKey) {
      return NextResponse.json(
        { error: 'Missing OPENROUTER_API_KEY environment variable' },
        { status: 500 }
      );
    }

    const formData = await request.formData();
    const file = formData.get('file');
    if (!file || typeof file.arrayBuffer !== 'function') {
      return NextResponse.json({ error: 'Missing file in form-data' }, { status: 400 });
    }

    const mimeType = file.type || 'image/jpeg';
    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.byteLength === 0) {
      return NextResponse.json({ error: 'Empty file' }, { status: 400 });
    }
    if (buffer.byteLength > 8 * 1024 * 1024) {
      return NextResponse.json({ error: 'File exceeds 8MB limit' }, { status: 413 });
    }

    const base64Data = buffer.toString('base64');
    const dataUrl = `data:${mimeType};base64,${base64Data}`;

    const prompt = [
      'You are an invoice OCR assistant for a wine sommelier inventory app in Hong Kong.',
      'Extract the invoice details from this wine supplier invoice image or PDF.',
      'Return ONLY a valid JSON object with this exact schema:',
      '{',
      '  "invoice_number": "string or null",',
      '  "supplier_name": "string or null",',
      '  "items": [',
      '    {',
      '      "wine_name": "string (clean wine name without qty/price)",',
      '      "vintage": "4-digit year string or NV",',
      '      "bottle_qty": number (integer total bottles; if cases e.g. 1x6, convert to 6),',
      '      "unit_cost": number (per-bottle cost in invoice currency, 0 if unknown)',
      '    }',
      '  ]',
      '}',
      'If multiple wines appear, include all of them in items. Do not invent values.',
    ].join('\n');

    // 第 1 層：平價模型優先
    const primaryResult = await callOpenRouter({
      apiKey,
      model: PRIMARY_MODEL,
      prompt,
      dataUrl,
    });

    if (primaryResult.ok && primaryResult.items.length > 0) {
      return NextResponse.json({
        ...primaryResult,
        usedFallback: false,
      });
    }

    // 第 2 層：解析失敗、截斷或 items 為空時，自動升級至高階模型
    const shouldFallback =
      FALLBACK_MODEL &&
      FALLBACK_MODEL !== PRIMARY_MODEL &&
      (!primaryResult.ok || primaryResult.items.length === 0);

    if (shouldFallback) {
      const fallbackResult = await callOpenRouter({
        apiKey,
        model: FALLBACK_MODEL,
        prompt,
        dataUrl,
      });

      if (fallbackResult.ok) {
        return NextResponse.json({
          ...fallbackResult,
          usedFallback: true,
          primaryError: primaryResult.ok ? 'Empty items from primary model' : primaryResult.error,
        });
      }

      return NextResponse.json(
        {
          error: fallbackResult.error || primaryResult.error,
          primaryModel: PRIMARY_MODEL,
          fallbackModel: FALLBACK_MODEL,
          primaryError: primaryResult.ok ? 'Empty items' : primaryResult.error,
          finishReason: fallbackResult.finishReason || primaryResult.finishReason || null,
        },
        { status: fallbackResult.status || 502 }
      );
    }

    if (!primaryResult.ok) {
      return NextResponse.json(
        {
          error: primaryResult.error,
          detail: primaryResult.detail || null,
          finishReason: primaryResult.finishReason || null,
          model: PRIMARY_MODEL,
        },
        { status: primaryResult.status || 502 }
      );
    }

    return NextResponse.json({
      ...primaryResult,
      usedFallback: false,
    });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'OCR error' }, { status: 500 });
  }
}