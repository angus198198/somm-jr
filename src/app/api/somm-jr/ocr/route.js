import { NextResponse } from 'next/server';

const MODEL = process.env.OPENROUTER_OCR_MODEL || 'google/gemini-3.8-flash';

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

    const orRes = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://somm-jr.vercel.app',
        'X-Title': 'Somm Jr. Invoice OCR',
      },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0.1,
        max_tokens: 2048,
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

    const orJson = await orRes.json();
    if (!orRes.ok) {
      return NextResponse.json(
        {
          error: orJson?.error?.message || 'OpenRouter OCR request failed',
          detail: orJson?.error || null,
        },
        { status: orRes.status }
      );
    }

    const rawText = orJson?.choices?.[0]?.message?.content || '';
    const parsed = extractJson(typeof rawText === 'string' ? rawText : JSON.stringify(rawText));
    if (!parsed) {
      return NextResponse.json(
        {
          error: 'Could not parse structured JSON from OCR output',
          rawText: String(rawText).slice(0, 500),
        },
        { status: 422 }
      );
    }

    const items = Array.isArray(parsed.items)
      ? parsed.items
          .map((item) => ({
            wine_name: String(item?.wine_name || '').trim(),
            vintage: String(item?.vintage || 'NV').trim() || 'NV',
            bottle_qty: Math.max(1, Math.round(Number(item?.bottle_qty || 1))),
            unit_cost: Math.max(0, Number(item?.unit_cost || 0)),
          }))
          .filter((item) => item.wine_name)
      : [];

    return NextResponse.json({
      ok: true,
      invoice_number: parsed.invoice_number ? String(parsed.invoice_number).trim() : null,
      supplier_name: parsed.supplier_name ? String(parsed.supplier_name).trim() : null,
      items,
      model: MODEL,
    });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'OCR error' }, { status: 500 });
  }
}