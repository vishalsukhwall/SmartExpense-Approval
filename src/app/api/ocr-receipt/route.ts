import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import type { IReceiptExtractedData } from '../../../types/spendGuard';

const PREFERRED_VISION_MODELS = [
  'meta-llama/llama-4-maverick-17b-128e-instruct',
  'llama-3.2-90b-vision-preview',
  'llama-3.2-11b-vision-preview',
  'meta-llama/llama-4-scout-17b-16e-instruct',
];

const PREFERRED_TEXT_MODELS = [
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
  'llama3-70b-8192',
  'gemma2-9b-it',
  'mixtral-8x7b-32768',
];

function computeReceiptHash(rawPayload?: string): string | null {
  if (!rawPayload || !rawPayload.trim()) return null;
  return crypto.createHash('sha256').update(rawPayload.trim()).digest('hex');
}

function parseClaimedAmount(val: number | string | null | undefined): number | null {
  if (val === undefined || val === null || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function parseAmountFromFileName(fileName?: string): number | null {
  if (!fileName) return null;
  const base = fileName.replace(/\.[^.]+$/, '');
  const match = base.match(/(?:^|[_-\s₹])(\d{2,7}(?:\.\d{1,2})?)(?:$|[_-\s])/);
  if (!match) return null;
  const parsed = parseFloat(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function deterministicParse(
  text: string,
  claimedNum: number | null,
  receiptHash: string | null,
  fileName?: string,
): IReceiptExtractedData {
  // Parse explicit currency/total patterns from actual OCR text; NEVER fabricate
  const amountMatches = [
    ...text.matchAll(
      /(?:Grand\s*Total|Total\s*Payable|Net\s*Amount|Total|Amount\s*Due|Bill\s*Total|₹|INR|Rs\.?)[:\s₹]*([0-9,]+(?:\.[0-9]{1,2})?)/gi,
    ),
  ];
  let extractedAmount: number | null = null;
  if (amountMatches.length > 0) {
    // Prefer the last Grand Total / Total match on a receipt (subtotal appears earlier)
    const lastMatch = amountMatches[amountMatches.length - 1];
    const parsed = parseFloat(lastMatch[1].replace(/,/g, ''));
    if (Number.isFinite(parsed) && parsed > 0) {
      extractedAmount = parsed;
    }
  }

  if (extractedAmount === null || !Number.isFinite(extractedAmount)) {
    extractedAmount = parseAmountFromFileName(fileName);
  }

  const dateMatch = text.match(
    /\d{4}-\d{2}-\d{2}|\d{2}[-/]\w{3}[-/]\d{4}|\d{2}\/\d{2}\/\d{4}/,
  );
  let extractedDate: string | null = null;
  if (dateMatch) {
    const parsedDt = new Date(dateMatch[0]);
    if (!Number.isNaN(parsedDt.getTime())) {
      extractedDate = parsedDt.toISOString().slice(0, 10);
    }
  }

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 3);
  const merchantMatch = text.match(
    /(?:Merchant|Vendor|Restaurant|Hotel|Shop|From):\s*(.+?)(?:\n|$)/im,
  );
  const extractedMerchant = merchantMatch
    ? merchantMatch[1].trim() || null
    : lines[0]?.slice(0, 60) || null;

  const mismatchDetected =
    claimedNum !== null &&
    extractedAmount !== null &&
    Math.abs(claimedNum - extractedAmount) > 1;

  return {
    extractedMerchant,
    extractedDate,
    extractedAmount:
      extractedAmount !== null && Number.isFinite(extractedAmount)
        ? extractedAmount
        : null,
    confidence: extractedAmount !== null ? 0.72 : 0,
    mismatchDetected,
    receiptHash,
    source: 'deterministic-fallback',
  };
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const stripped = raw
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();
  const firstBrace = stripped.indexOf('{');
  const lastBrace = stripped.lastIndexOf('}');
  const candidate =
    firstBrace !== -1 && lastBrace > firstBrace
      ? stripped.slice(firstBrace, lastBrace + 1)
      : stripped;
  try {
    const parsed = JSON.parse(candidate);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

async function fetchLiveGroqModels(apiKey: string): Promise<string[]> {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { data?: { id?: string }[] };
    return (json.data || [])
      .map((m) => m.id)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);
  } catch {
    return [];
  }
}

async function callGroqChat(params: {
  apiKey: string;
  models: string[];
  messages: unknown[];
  useJsonFormat: boolean;
}): Promise<{ content?: string; lastError: string }> {
  let lastError = '';
  for (const model of params.models) {
    const requestBody: Record<string, unknown> = {
      model,
      temperature: 0.1,
      messages: params.messages,
    };
    if (params.useJsonFormat) {
      requestBody.response_format = { type: 'json_object' };
    }

    const groqRes = await fetch(
      'https://api.groq.com/openai/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${params.apiKey}`,
        },
        body: JSON.stringify(requestBody),
      },
    );

    const rawBody = await groqRes.text();
    if (groqRes.ok) {
      const groqJson = JSON.parse(rawBody) as {
        choices?: { message?: { content?: string } }[];
      };
      const content = groqJson.choices?.[0]?.message?.content;
      if (content) return { content, lastError: '' };
      lastError = 'Groq returned an empty response.';
    } else {
      try {
        const errJson = JSON.parse(rawBody) as { error?: { message?: string } };
        lastError = errJson.error?.message || rawBody;
      } catch {
        lastError = rawBody || `Groq HTTP ${groqRes.status}`;
      }
    }
  }
  return { lastError };
}

async function runTesseractOcrOnImage(imagePayload: string): Promise<string> {
  const base64Clean = imagePayload.includes(',')
    ? imagePayload.split(',')[1]
    : imagePayload;
  const imgBuffer = Buffer.from(base64Clean, 'base64');
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng');
  try {
    const result = await worker.recognize(imgBuffer);
    return result.data?.text?.trim() || '';
  } finally {
    await worker.terminate();
  }
}

function buildResultFromParsed(params: {
  parsed: Record<string, unknown>;
  claimedNum: number | null;
  receiptHash: string | null;
  source: IReceiptExtractedData['source'];
}): IReceiptExtractedData {
  const rawAmountField = params.parsed.amount ?? params.parsed.extractedAmount;
  const rawExtracted =
    rawAmountField !== undefined &&
    rawAmountField !== null &&
    String(rawAmountField).trim() !== ''
      ? Number(String(rawAmountField).replace(/[^0-9.-]/g, ''))
      : null;
  const extractedAmount =
    rawExtracted !== null && Number.isFinite(rawExtracted) && rawExtracted > 0
      ? rawExtracted
      : null;

  const rawMerchantField =
    params.parsed.merchant ?? params.parsed.extractedMerchant;
  const extractedMerchant =
    typeof rawMerchantField === 'string' &&
    rawMerchantField.trim() &&
    rawMerchantField.trim().toLowerCase() !== 'unknown merchant'
      ? rawMerchantField.trim()
      : null;

  const rawDateField = params.parsed.date ?? params.parsed.extractedDate;
  const extractedDate =
    typeof rawDateField === 'string' && rawDateField.trim()
      ? rawDateField.trim()
      : null;

  const mismatchDetected =
    params.claimedNum !== null &&
    extractedAmount !== null &&
    Math.abs(params.claimedNum - extractedAmount) > 1;

  return {
    extractedMerchant,
    extractedDate,
    extractedAmount,
    confidence:
      extractedAmount !== null
        ? Number(params.parsed.confidence ?? 0.9)
        : 0,
    mismatchDetected,
    receiptHash: params.receiptHash,
    source: params.source,
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      imageBase64,
      imageUrl,
      fileData,
      receiptText,
      fileName,
      claimedAmount,
    } = body as {
      imageBase64?: string;
      imageUrl?: string;
      fileData?: string;
      receiptText?: string;
      fileName?: string;
      claimedAmount?: number | string | null;
    };

    const resolvedImage = (imageBase64 || imageUrl || fileData || '').trim();
    const isVision = Boolean(resolvedImage);
    const claimedNum = parseClaimedAmount(claimedAmount);
    const rawPayload = resolvedImage || receiptText || '';
    const receiptHash = computeReceiptHash(rawPayload);
    const apiKey = process.env.GROQ_API_KEY?.trim();

    const strictInstruction =
      'Extract merchant, date (YYYY-MM-DD), and final total payable amount from this receipt. ' +
      'If the total amount is illegible, missing, or uncertain, return null for amount. ' +
      'NEVER guess or default to 15000, 1250, or any placeholder number. ' +
      'Return ONLY valid JSON: {"merchant": string | null, "date": string | null, "amount": number | null, "confidence": number}.';

    const liveModels = apiKey ? await fetchLiveGroqModels(apiKey) : [];

    // Resolve active text models dynamically from Groq /models list
    const liveTextModels = liveModels.filter(
      (id) =>
        !/whisper|tts|guard|prompt-guard|safeguard|orpheus/i.test(id) &&
        !/vision|scout|maverick/i.test(id),
    );
    const textModelsToTry =
      liveTextModels.length > 0
        ? [
            ...PREFERRED_TEXT_MODELS.filter((m) => liveTextModels.includes(m)),
            ...liveTextModels.filter((m) => !PREFERRED_TEXT_MODELS.includes(m)),
          ]
        : PREFERRED_TEXT_MODELS;

    if (isVision) {
      // 1. Try active Groq Vision models if available on this API key
      const liveVisionModels = liveModels.filter((id) =>
        /vision|llama-4|scout|maverick/i.test(id),
      );
      const visionModelsToTry =
        liveVisionModels.length > 0
          ? [
              ...PREFERRED_VISION_MODELS.filter((m) =>
                liveVisionModels.includes(m),
              ),
              ...liveVisionModels.filter(
                (m) => !PREFERRED_VISION_MODELS.includes(m),
              ),
            ]
          : liveModels.length > 0
            ? [] // Live list succeeded and has ZERO vision models enabled -> go straight to Tesseract!
            : PREFERRED_VISION_MODELS;

      let lastVisionError = '';
      if (apiKey && visionModelsToTry.length > 0) {
        const imageDataUrl =
          resolvedImage.startsWith('data:') || resolvedImage.startsWith('http')
            ? resolvedImage
            : `data:image/jpeg;base64,${resolvedImage}`;

        const visionRes = await callGroqChat({
          apiKey,
          models: visionModelsToTry,
          useJsonFormat: false,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'image_url', image_url: { url: imageDataUrl } },
                {
                  type: 'text',
                  text: `${strictInstruction}${fileName ? ` Receipt file: ${fileName}.` : ''}`,
                },
              ],
            },
          ],
        });

        if (visionRes.content) {
          const parsed = extractJsonObject(visionRes.content);
          if (parsed) {
            return NextResponse.json({
              success: true,
              data: buildResultFromParsed({
                parsed,
                claimedNum,
                receiptHash,
                source: 'groq-vision',
              }),
            });
          }
        }
        lastVisionError = visionRes.lastError;
      }

      // 2. Automatic Tesseract.js OCR + Groq Text LLM JSON Extraction fallback
      try {
        const ocrText = await runTesseractOcrOnImage(resolvedImage);
        if (ocrText) {
          if (apiKey && textModelsToTry.length > 0) {
            const textRes = await callGroqChat({
              apiKey,
              models: textModelsToTry,
              useJsonFormat: true,
              messages: [
                { role: 'system', content: strictInstruction },
                { role: 'user', content: `Receipt OCR text:\n${ocrText}` },
              ],
            });
            if (textRes.content) {
              const parsed = extractJsonObject(textRes.content);
              if (parsed) {
                return NextResponse.json({
                  success: true,
                  data: buildResultFromParsed({
                    parsed,
                    claimedNum,
                    receiptHash,
                    source: 'groq-text',
                  }),
                });
              }
            }
          }

          // Deterministic parse of REAL Tesseract OCR text (never dummy sample)
          const parsedFromTesseract = deterministicParse(
            ocrText,
            claimedNum,
            receiptHash,
            fileName,
          );
          return NextResponse.json({ success: true, data: parsedFromTesseract });
        }
      } catch (tessErr) {
        console.warn('[OCR] Tesseract fallback error:', tessErr);
      }

      return NextResponse.json(
        {
          success: false,
          error:
            lastVisionError ||
            'Could not extract receipt details from the uploaded image.',
          data: {
            extractedMerchant: null,
            extractedDate: null,
            extractedAmount: null,
            confidence: 0,
            mismatchDetected: false,
            receiptHash,
            source: 'groq-vision',
          } satisfies IReceiptExtractedData,
        },
        { status: 502 },
      );
    }

    // Text-only receipt flow
    if (apiKey) {
      const textRes = await callGroqChat({
        apiKey,
        models: textModelsToTry,
        useJsonFormat: true,
        messages: [
          { role: 'system', content: strictInstruction },
          { role: 'user', content: `Receipt text:\n${receiptText || ''}` },
        ],
      });
      if (textRes.content) {
        const parsed = extractJsonObject(textRes.content);
        if (parsed) {
          return NextResponse.json({
            success: true,
            data: buildResultFromParsed({
              parsed,
              claimedNum,
              receiptHash,
              source: 'groq-text',
            }),
          });
        }
      }
    }

    const fallback = deterministicParse(
      receiptText || '',
      claimedNum,
      receiptHash,
      fileName,
    );
    return NextResponse.json({ success: true, data: fallback });
  } catch (err: unknown) {
    console.error('[OCR] Error:', err);
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'OCR failed.',
      },
      { status: 500 },
    );
  }
}
