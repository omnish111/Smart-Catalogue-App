import { GoogleGenAI, Type } from '@google/genai';
import {
  LANGUAGE_NAME_MAP,
  type AllowedLanguageCode,
  type DescriptionLength,
  type DescriptionTone,
} from '../config/constants';
import { getRuntimeConfig } from '../config/env';
import { generatedDescriptionOutputSchema } from '../schemas/integration.schema';
import { AppError } from '../utils/appError';

export interface GenerateDescriptionInput {
  name: string;
  category?: string;
  keyFeatures?: string | string[];
  tone: DescriptionTone;
  length: DescriptionLength;
  language: AllowedLanguageCode;
}

export interface GenerateDescriptionResult {
  description: string;
  suggestedTags: string[];
  model: string;
  provider: 'gemini-text';
}

const LENGTH_GUIDANCE: Readonly<Record<DescriptionLength, string>> = {
  short: 'Write 1 concise paragraph (40-70 words).',
  medium: 'Write 1-2 crisp paragraphs (80-130 words).',
  detailed: 'Write 2-3 rich, scannable paragraphs (150-220 words).',
};

const TONE_GUIDANCE: Readonly<Record<DescriptionTone, string>> = {
  professional: 'Use a clear, trustworthy, modern e-commerce tone.',
  casual: 'Use a warm, approachable, conversational tone.',
  luxury: 'Use a refined, understated editorial luxury tone.',
  concise: 'Use crisp, direct, benefit-first copy with zero fluff.',
};

function mapGeminiTextError(err: unknown, model: string): AppError {
  if (err instanceof AppError) return err;

  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : undefined;
  const message = err instanceof Error ? err.message : '';
  const lower = message.toLowerCase();

  if (status === 429 || lower.includes('quota') || lower.includes('rate limit') || lower.includes('resource_exhausted')) {
    return AppError.tooManyRequests(
      'Gemini text generation rate limit reached. Please wait a moment and try again.',
      'GEMINI_RATE_LIMITED',
    );
  }
  if (lower.includes('timeout') || lower.includes('timed out') || lower.includes('abort')) {
    return AppError.gatewayTimeout('Gemini description request timed out. Please try again.');
  }
  if (status === 401 || status === 403 || lower.includes('api key')) {
    return AppError.badGateway(
      'Gemini text authentication failed. Verify GEMINI_API_KEY configuration.',
      'GEMINI_AUTH_ERROR',
    );
  }
  if (status === 404 || lower.includes('not_found') || lower.includes('not found')) {
    return AppError.badGateway(
      `Configured Gemini model "${model}" was not found or is unsupported. Update GEMINI_TEXT_MODEL in backend/.env.`,
      'GEMINI_MODEL_NOT_FOUND',
    );
  }
  return AppError.badGateway(
    'Failed to generate product description with Gemini.',
    'GEMINI_UPSTREAM_ERROR',
  );
}

export async function generateProductDescription(
  input: GenerateDescriptionInput,
): Promise<GenerateDescriptionResult> {
  const cfg = getRuntimeConfig();
  if (!cfg.geminiApiKey) {
    throw AppError.serviceUnavailable(
      'Gemini text service is not configured. Missing environment variable: GEMINI_API_KEY.',
      'GEMINI_NOT_CONFIGURED',
    );
  }

  const featuresText = Array.isArray(input.keyFeatures)
    ? input.keyFeatures.filter(Boolean).join(', ')
    : input.keyFeatures?.trim();

  const languageName = LANGUAGE_NAME_MAP[input.language];
  const prompt = [
    'You are an experienced e-commerce copywriter creating product catalogue content.',
    `Write a product description in ${languageName} (${input.language}).`,
    `Product Name: ${input.name}`,
    input.category ? `Category: ${input.category}` : '',
    featuresText ? `Key Features / Materials: ${featuresText}` : '',
    `Tone: ${TONE_GUIDANCE[input.tone]}`,
    `Length: ${LENGTH_GUIDANCE[input.length]}`,
    'Return ONLY valid JSON matching the schema with:',
    '- description: plain text product description (no markdown headings or code fences).',
    '- suggestedTags: 4 to 6 short lowercase search tags relevant to the product.',
  ]
    .filter(Boolean)
    .join('\n');

  const ai = new GoogleGenAI({ apiKey: cfg.geminiApiKey });
  const model = cfg.geminiTextModel;

  let rawText: string | undefined;
  try {
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            description: { type: Type.STRING },
            suggestedTags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['description', 'suggestedTags'],
        },
      },
    });
    rawText = response.text;
  } catch (err) {
    throw mapGeminiTextError(err, model);
  }

  if (!rawText) {
    throw AppError.badGateway('Gemini returned an empty description response.', 'GEMINI_EMPTY_RESPONSE');
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw AppError.badGateway('Gemini returned malformed JSON for the description.', 'GEMINI_INVALID_JSON');
  }

  const validated = generatedDescriptionOutputSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw AppError.badGateway(
      'Gemini response did not match the expected description schema.',
      'GEMINI_INVALID_SCHEMA',
    );
  }

  return {
    description: validated.data.description,
    suggestedTags: Array.from(new Set(validated.data.suggestedTags.map((t) => t.toLowerCase()))),
    model,
    provider: 'gemini-text',
  };
}
