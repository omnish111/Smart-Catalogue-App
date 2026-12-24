import { GoogleGenAI, Type } from '@google/genai';
import {
  LANGUAGE_NAME_MAP,
  MAX_DESCRIPTION_LENGTH,
  type AllowedLanguageCode,
  type DescriptionLength,
  type DescriptionTone,
  type ProductGender,
} from '../config/constants';
import { getRuntimeConfig } from '../config/env';
import { generatedDescriptionOutputSchema } from '../schemas/integration.schema';
import { AppError } from '../utils/appError';
import { fetchSafeExternalImage } from '../utils/ssrf';
import { readLocalImageBuffer } from './storage.service';

export interface GenerateDescriptionInput {
  name?: string;
  gender?: ProductGender;
  material?: string;
  category?: string;
  imageUrl?: string;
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

const TONE_GUIDANCE: Readonly<Record<DescriptionTone, string>> = {
  professional: 'Use a clear, trustworthy, modern e-commerce tone.',
  casual: 'Use a warm, approachable, conversational tone.',
  luxury: 'Use a refined, understated editorial luxury tone.',
  concise: 'Use crisp, direct, benefit-first copy with zero fluff.',
};

function normalizeStructuredDescription(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\*\*/g, '')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/^[*-]\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function truncateDescription(text: string, maxLen = MAX_DESCRIPTION_LENGTH): string {
  const trimmed = normalizeStructuredDescription(text);
  if (trimmed.length <= maxLen) return trimmed;
  const sliced = trimmed.slice(0, maxLen);
  const lastNewline = sliced.lastIndexOf('\n');
  if (lastNewline >= Math.floor(maxLen * 0.65)) {
    return sliced.slice(0, lastNewline).trim();
  }
  const lastSentence = Math.max(
    sliced.lastIndexOf('. '),
    sliced.lastIndexOf('! '),
    sliced.lastIndexOf('? '),
  );
  if (lastSentence >= Math.floor(maxLen * 0.6)) {
    return sliced.slice(0, lastSentence + 1).trim();
  }
  const lastSpace = sliced.lastIndexOf(' ');
  if (lastSpace >= Math.floor(maxLen * 0.6)) {
    return sliced.slice(0, lastSpace).trim();
  }
  return sliced.trim();
}

function mapGeminiTextError(err: unknown): AppError {
  if (err instanceof AppError) return err;

  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : undefined;
  const message = err instanceof Error ? err.message : '';
  const lower = message.toLowerCase();

  if (status === 429 || lower.includes('quota') || lower.includes('rate limit') || lower.includes('resource_exhausted')) {
    return AppError.tooManyRequests(
      'Too many requests. Please wait a moment and try again.',
      'GEMINI_RATE_LIMITED',
    );
  }
  if (lower.includes('timeout') || lower.includes('timed out') || lower.includes('abort')) {
    return AppError.gatewayTimeout('Failed to generate description. Please try again.');
  }
  if (status === 401 || status === 403 || lower.includes('api key')) {
    return AppError.badGateway('Failed to generate description.', 'GEMINI_AUTH_ERROR');
  }
  if (status === 404 || lower.includes('not_found') || lower.includes('not found')) {
    return AppError.badGateway('Failed to generate description.', 'GEMINI_MODEL_NOT_FOUND');
  }
  return AppError.badGateway('Failed to generate description.', 'GEMINI_UPSTREAM_ERROR');
}

export async function generateProductDescription(
  input: GenerateDescriptionInput,
): Promise<GenerateDescriptionResult> {
  const featuresText = Array.isArray(input.keyFeatures)
    ? input.keyFeatures.map((s) => s.trim()).filter(Boolean).join(', ')
    : input.keyFeatures?.trim();

  const trimmedName = input.name?.trim();
  const trimmedMaterial = input.material?.trim();
  const trimmedCategory = input.category?.trim();
  const trimmedImageUrl = input.imageUrl?.trim();

  const hasTextContext = Boolean(
    trimmedName || input.gender || trimmedMaterial || trimmedCategory || featuresText,
  );

  let attachedImage: { buffer: Buffer; mimeType: string } | null = null;
  if (trimmedImageUrl) {
    const lowerUrl = trimmedImageUrl.toLowerCase();
    const isSvgSample =
      lowerUrl.startsWith('/samples/') || lowerUrl.startsWith('data:image/svg+xml');
    if (!isSvgSample) {
      const localImage = await readLocalImageBuffer(trimmedImageUrl);
      if (localImage) {
        attachedImage = { buffer: localImage.buffer, mimeType: localImage.mimeType };
      } else {
        const fetched = await fetchSafeExternalImage(trimmedImageUrl);
        attachedImage = { buffer: fetched.buffer, mimeType: fetched.mimeType };
      }
    }
  }

  if (!attachedImage && !hasTextContext) {
    throw AppError.badRequest(
      'Provide product details or upload a JPG/PNG image to generate a description.',
      { imageUrl: 'Provide product details or upload a JPG/PNG image.' },
      'VALIDATION_ERROR',
    );
  }

  const cfg = getRuntimeConfig();
  if (!cfg.geminiApiKey) {
    throw AppError.serviceUnavailable(
      'Failed to generate description. Service is not configured.',
      'GEMINI_NOT_CONFIGURED',
    );
  }

  const languageName = LANGUAGE_NAME_MAP[input.language];
  const prompt = [
    'You are an experienced e-commerce copywriter creating clear, original Smart Catalogue product descriptions.',
    `Write in ${languageName} (${input.language}).`,
    attachedImage
      ? 'Inspect the attached product photo alongside any provided details. Mention only details you can genuinely see or that are supplied (color, pattern, texture, cut, shape, neckline, sleeves, finish, accents, closures, or material).'
      : '',
    trimmedName ? `Product Name: ${trimmedName}` : '',
    input.gender ? `Gender: ${input.gender}` : '',
    trimmedMaterial ? `Material: ${trimmedMaterial}` : '',
    trimmedCategory ? `Category: ${trimmedCategory}` : '',
    featuresText ? `Key Features / Styling Notes: ${featuresText}` : '',
    `Tone: ${TONE_GUIDANCE[input.tone]}`,
    '',
    'LAYOUT FORMAT (keep this clean visual layout consistent, while keeping the writing itself natural and unique for every product):',
    '1. A short opening (1–3 natural sentences) introducing this specific product in your own words.',
    '2. One blank line, then the plain heading: Key Features',
    '3. 3–5 concise bullet points starting with "• ", each highlighting a distinct real trait from the image or details (no trailing period).',
    '4. One blank line, then one natural closing line starting with "Ideal For: " describing suitable occasions, settings, or uses, ending with a period.',
    '',
    'ORIGINALITY & VARIETY (important):',
    '- Keep ONLY the layout format consistent across products — do NOT reuse the same wording, sentence patterns, verbs, or adjectives from product to product.',
    '- Avoid cliché catalogue openers and repeated phrases such as "Elevate your...", "Make a statement with...", "Step out in...", "Upgrade your wardrobe...", "Crafted with precision...", or "Designed for the modern...".',
    '- Vary how you start the opening sentence, how you phrase each bullet point, and how you close the "Ideal For:" line so every description reads freshly written for that exact product.',
    '- Let the actual product image and details drive the vocabulary, rhythm, and emphasis.',
    '',
    'Accuracy & formatting rules:',
    '- Base every claim strictly on the attached image and provided fields; never invent brands, prices, certifications, or unverified specs.',
    `- Plain text only (NO markdown **bold**, # headings, or code fences). Aim for concise, scannable copy (strict maximum ${MAX_DESCRIPTION_LENGTH} characters).`,
    'Return ONLY valid JSON matching the schema with:',
    `- description: the formatted plain-text description (at most ${MAX_DESCRIPTION_LENGTH} characters).`,
    '- suggestedTags: 3 to 5 short lowercase search tags relevant to this product.',
  ]
    .filter((line) => line !== undefined)
    .join('\n');

  const contents = attachedImage
    ? [
        {
          role: 'user',
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType: attachedImage.mimeType,
                data: attachedImage.buffer.toString('base64'),
              },
            },
          ],
        },
      ]
    : prompt;

  const ai = new GoogleGenAI({ apiKey: cfg.geminiApiKey });
  const model = cfg.geminiTextModel;

  let rawText: string | undefined;
  try {
    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        temperature: 0.9,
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
    throw mapGeminiTextError(err);
  }

  if (!rawText) {
    throw AppError.badGateway('Failed to generate description.', 'GEMINI_EMPTY_RESPONSE');
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw AppError.badGateway('Failed to generate description.', 'GEMINI_INVALID_JSON');
  }

  const validated = generatedDescriptionOutputSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw AppError.badGateway('Failed to generate description.', 'GEMINI_INVALID_SCHEMA');
  }

  return {
    description: truncateDescription(validated.data.description, MAX_DESCRIPTION_LENGTH),
    suggestedTags: Array.from(new Set(validated.data.suggestedTags.map((t) => t.toLowerCase()))),
    model,
    provider: 'gemini-text',
  };
}
