import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { inputData, contextMode } = body;

    if (!inputData || typeof inputData !== 'string' || !inputData.trim()) {
      return NextResponse.json(
        { error: 'Valid input text or payload is required.' },
        { status: 400 }
      );
    }

    const apiKey = process.env.GROQ_API_KEY?.trim();
    if (!apiKey || apiKey === 'YAHAN_GSK_KEY_PASTE_KARO') {
      return NextResponse.json(
        {
          success: false,
          error:
            'GROQ_API_KEY is missing or still set to placeholder in advaiya-starter/.env.local. Set a valid gsk_ key and restart the dev server.',
        },
        { status: 500 }
      );
    }

    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'qwen/qwen3.8-27b',
        response_format: { type: 'json_object' },
        temperature: 0.1,
        messages: [
          {
            role: 'system',
            content: `You are an Enterprise AI Solutions Engine. Analyze the provided input strictly without hallucinating facts. Return ONLY valid JSON matching this exact schema:
{
  "summary": "Executive 2-line summary",
  "riskScore": 85,
  "status": "CRITICAL | MODERATE | OPTIMAL",
  "keyFindings": [
    { "title": "Finding title", "detail": "Detailed explanation", "citation": "Exact reference or line from input" }
  ],
  "recommendedActions": ["Action 1", "Action 2"]
}`,
          },
          {
            role: 'user',
            content: `Context Mode: ${contextMode || 'Enterprise Analysis'}\n\nInput Data:\n${inputData}`,
          },
        ],
      }),
    });

    const rawBody = await res.text();
    let json: {
      error?: { message?: string };
      choices?: Array<{ message?: { content?: string } }>;
    };
    try {
      json = JSON.parse(rawBody);
    } catch {
      throw new Error(`Groq API returned non-JSON response (HTTP ${res.status})`);
    }

    if (!res.ok) {
      throw new Error(
        `Groq API error (HTTP ${res.status}): ${json.error?.message || 'Request failed'}`
      );
    }

    const content = json.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error('Groq API returned an empty completion.');
    }

    const parsed = JSON.parse(content);
    return NextResponse.json({ success: true, data: parsed });
  } catch (error: unknown) {
    console.error('API Analysis Error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to process AI request.',
      },
      { status: 500 }
    );
  }
}
