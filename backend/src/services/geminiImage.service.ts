import { GoogleGenAI } from '@google/genai';
import type { EnhanceMode, EnhancePreset, StorageProvider } from '../config/constants';
import { getRuntimeConfig } from '../config/env';
import { AppError } from '../utils/appError';
import { assertValidImageBuffer } from '../utils/fileValidation';
import { fetchSafeExternalImage } from '../utils/ssrf';
import { readLocalImageBuffer, saveImage } from './storage.service';

export interface EnhanceOrGenerateImageInput {
  mode: EnhanceMode;
  file?: { buffer: Buffer; mimetype: string };
  imageUrl?: string;
  preset?: EnhancePreset | null;
  prompt?: string;
  productName?: string;
  category?: string;
}

export interface EnhanceOrGenerateImageResult {
  originalUrl: string | null;
  enhancedUrl: string;
  storageProvider: StorageProvider;
  storageKey: string | null;
  enhancedStorageKey: string;
  preset: EnhancePreset | null;
  model: string;
  provider: 'gemini-image';
}

const NEUTRAL_ENHANCE_FALLBACK =
  'Professionally enhance this product photograph with clean balanced exposure, crisp sharpness, and accurate true-to-life colors while preserving exact product shape, fabric texture, colors, labels, and logos.';

const PRESET_INSTRUCTIONS: Readonly<Record<EnhancePreset, string>> = {
  studio_lighting:
    'STRICTLY apply professional studio lighting: transform the lighting into soft diffused dual-softbox studio key lighting with clean fill, balanced exposure, natural shadows, subtle highlight separation, and true-to-life color rendition suitable for a premium catalogue.',
  clean_white_bg:
    'STRICTLY remove the entire existing background and place this exact product isolated on a seamless, solid pure white studio background (#FFFFFF) with only a soft, natural contact shadow directly beneath it. Leave zero original background elements or clutter.',
  lifestyle_upgrade:
    'STRICTLY place this exact product naturally into a refined, minimalist editorial lifestyle scene with tasteful neutral surfaces, warm diffused natural daylight, subtle complementary props, and shallow depth of field while keeping the product as the sharp hero subject.',
  sharp_ecommerce:
    'STRICTLY apply crisp e-commerce retouching: enhance sharpness, micro-contrast, white balance, fabric weave/stitching clarity, and noise reduction with clean centered storefront framing while preserving exact product proportions, materials, and branding.',
};

function extractInlineImage(response: {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        inlineData?: { data?: string; mimeType?: string };
      }>;
    };
  }>;
}): { buffer: Buffer; mimeType: string } | null {
  for (const candidate of response.candidates ?? []) {
    for (const part of candidate.content?.parts ?? []) {
      const data = part.inlineData?.data;
      if (data && typeof data === 'string') {
        const mimeType = part.inlineData?.mimeType || 'image/png';
        return {
          buffer: Buffer.from(data, 'base64'),
          mimeType,
        };
      }
    }
  }
  return null;
}

function mapGeminiError(err: unknown): AppError {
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
    return AppError.gatewayTimeout('Failed to enhance image. Please try again.');
  }
  if (status === 401 || status === 403 || lower.includes('api key')) {
    return AppError.badGateway('Failed to enhance image.', 'GEMINI_AUTH_ERROR');
  }
  if (status === 404 || lower.includes('not_found') || lower.includes('not found')) {
    return AppError.badGateway('Failed to enhance image.', 'GEMINI_MODEL_NOT_FOUND');
  }
  return AppError.badGateway('Failed to enhance image.', 'GEMINI_UPSTREAM_ERROR');
}

export function buildImagePrompt(input: EnhanceOrGenerateImageInput): string {
  const userDirection = input.prompt?.trim();
  const productContext = [
    input.productName ? `Product: ${input.productName.trim()}.` : '',
    input.category ? `Category: ${input.category.trim()}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const fidelityRule =
    'Preserve the exact product identity, garment design, fabric texture, colors, labels, and logos. No watermarks and no overlaid text.';

  // Case 1: Preset selected — strictly follow the selected preset (plus optional user direction)
  if (input.preset) {
    return [
      PRESET_INSTRUCTIONS[input.preset],
      userDirection ? `Additional user art direction: ${userDirection}.` : '',
      productContext,
      fidelityRule,
    ]
      .filter(Boolean)
      .join(' ');
  }

  // Case 2: No preset selected + user wrote a prompt — follow ONLY user direction (no preset injected)
  if (userDirection) {
    return [userDirection, productContext, fidelityRule].filter(Boolean).join(' ');
  }

  // Case 3: Neither preset nor prompt provided — neutral enhancement only (no forced background/scene preset)
  return [NEUTRAL_ENHANCE_FALLBACK, productContext, fidelityRule].filter(Boolean).join(' ');
}

export async function enhanceOrGenerateImage(
  input: EnhanceOrGenerateImageInput,
): Promise<EnhanceOrGenerateImageResult> {
  if (input.mode !== 'enhance') {
    throw AppError.badRequest(
      'Only upload-based image enhancement mode is supported.',
      { mode: 'Only "enhance" mode is supported.' },
      'VALIDATION_ERROR',
    );
  }

  if (!input.file && !input.imageUrl?.trim()) {
    throw AppError.badRequest('Please upload image', { image: 'Please upload image' }, 'IMAGE_REQUIRED');
  }

  if (!input.file && input.imageUrl) {
    const lowerUrl = input.imageUrl.trim().toLowerCase();
    if (lowerUrl.startsWith('/samples/') || lowerUrl.startsWith('data:image/svg+xml')) {
      throw new AppError({
        statusCode: 400,
        code: 'UNSUPPORTED_IMAGE_FORMAT',
        severity: 'warning',
        message: 'SVG sample illustrations cannot be enhanced directly. Please upload a JPG, JPEG, or PNG image.',
        fieldErrors: {
          imageUrl: 'Please upload a JPG, JPEG, or PNG image.',
        },
      });
    }
  }

  const cfg = getRuntimeConfig();
  if (!cfg.geminiApiKey) {
    throw AppError.serviceUnavailable(
      'Failed to enhance image. Service is not configured.',
      'GEMINI_NOT_CONFIGURED',
    );
  }

  let sourceBuffer: Buffer;
  let sourceMimeType: string;

  if (input.file) {
    sourceMimeType = assertValidImageBuffer(input.file.buffer, input.file.mimetype);
    sourceBuffer = input.file.buffer;
  } else {
    const trimmedUrl = input.imageUrl!.trim();
    const localImage = await readLocalImageBuffer(trimmedUrl);
    if (localImage) {
      sourceBuffer = localImage.buffer;
      sourceMimeType = localImage.mimeType;
    } else {
      const fetched = await fetchSafeExternalImage(trimmedUrl);
      sourceBuffer = fetched.buffer;
      sourceMimeType = fetched.mimeType;
    }
  }

  // Persist original image so UI can render before/after comparison reliably
  const originalSaved = await saveImage(sourceBuffer, sourceMimeType, { prefix: 'orig' });
  const originalStoredUrl = originalSaved.url;
  const originalStoredKey = originalSaved.storageKey;

  const promptText = buildImagePrompt(input);
  const contents = [
    {
      role: 'user',
      parts: [
        { text: promptText },
        {
          inlineData: {
            mimeType: sourceMimeType,
            data: sourceBuffer.toString('base64'),
          },
        },
      ],
    },
  ];

  const ai = new GoogleGenAI({ apiKey: cfg.geminiApiKey });
  const model = cfg.geminiImageModel;

  let extracted: { buffer: Buffer; mimeType: string } | null = null;

  try {
    const firstAttempt = await ai.models.generateContent({
      model,
      contents,
      config: {
        responseModalities: ['IMAGE'],
      },
    });
    extracted = extractInlineImage(firstAttempt);

    if (!extracted) {
      const fallbackAttempt = await ai.models.generateContent({
        model,
        contents,
        config: {
          responseModalities: ['TEXT', 'IMAGE'],
        },
      });
      extracted = extractInlineImage(fallbackAttempt);
    }
  } catch (err) {
    throw mapGeminiError(err);
  }

  if (!extracted) {
    throw AppError.badGateway('Failed to enhance image.', 'GEMINI_NO_IMAGE_RETURNED');
  }

  const enhancedSaved = await saveImage(extracted.buffer, extracted.mimeType, {
    prefix: 'enh',
  });

  return {
    originalUrl: originalStoredUrl,
    enhancedUrl: enhancedSaved.url,
    storageProvider: enhancedSaved.storageProvider,
    storageKey: originalStoredKey,
    enhancedStorageKey: enhancedSaved.storageKey,
    preset: input.preset ?? null,
    model,
    provider: 'gemini-image',
  };
}
