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
  preset: EnhancePreset;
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
  preset: EnhancePreset;
  model: string;
  provider: 'gemini-image';
}

const PRESET_INSTRUCTIONS: Readonly<Record<EnhancePreset, string>> = {
  studio_lighting:
    'Enhance this product photograph with balanced softbox studio lighting, crisp natural shadows, accurate color rendition, and subtle highlight separation suitable for a premium e-commerce catalogue.',
  clean_white_bg:
    'Isolate the exact product cleanly onto a seamless pure white studio background (#FFFFFF) with a soft, natural contact shadow underneath. Keep product shape, textures, labels, and logos completely faithful.',
  lifestyle_upgrade:
    'Place this exact product naturally in a refined, minimalist editorial lifestyle scene with complementary natural props, warm diffused daylight, and shallow depth of field while keeping the product as the sharp hero subject.',
  sharp_ecommerce:
    'Professionally retouch this product image for e-commerce: improve sharpness, clarity, white balance, micro-contrast, and framing while preserving exact product proportions, materials, and branding.',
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

function mapGeminiError(err: unknown, contextLabel: string, model: string, envVarName: string): AppError {
  if (err instanceof AppError) return err;

  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : undefined;
  const message = err instanceof Error ? err.message : '';
  const lower = message.toLowerCase();

  if (status === 429 || lower.includes('quota') || lower.includes('rate limit') || lower.includes('resource_exhausted')) {
    return AppError.tooManyRequests(
      `Gemini ${contextLabel} rate limit reached. Please wait a moment and try again.`,
      'GEMINI_RATE_LIMITED',
    );
  }
  if (lower.includes('timeout') || lower.includes('timed out') || lower.includes('abort')) {
    return AppError.gatewayTimeout(`Gemini ${contextLabel} request timed out. Please try again.`);
  }
  if (status === 401 || status === 403 || lower.includes('api key')) {
    return AppError.badGateway(
      `Gemini ${contextLabel} authentication failed. Verify GEMINI_API_KEY configuration.`,
      'GEMINI_AUTH_ERROR',
    );
  }
  if (status === 404 || lower.includes('not_found') || lower.includes('not found')) {
    return AppError.badGateway(
      `Configured Gemini model "${model}" was not found or is unsupported. Update ${envVarName} in backend/.env.`,
      'GEMINI_MODEL_NOT_FOUND',
    );
  }
  return AppError.badGateway(
    `Gemini ${contextLabel} service failed to complete the request.`,
    'GEMINI_UPSTREAM_ERROR',
  );
}

export function buildImagePrompt(input: EnhanceOrGenerateImageInput): string {
  const presetPrompt = PRESET_INSTRUCTIONS[input.preset];
  const extra = input.prompt?.trim();
  const productContext = [
    input.productName ? `Product: ${input.productName.trim()}.` : '',
    input.category ? `Category: ${input.category.trim()}.` : '',
  ]
    .filter(Boolean)
    .join(' ');

  if (input.mode === 'generate') {
    const core = extra
      ? `Generate a high-resolution studio product photograph for e-commerce: ${extra}.`
      : `Generate a high-resolution studio product photograph for e-commerce showcasing ${input.productName?.trim() || 'a modern artisan consumer product'}.`;
    return [core, productContext, presetPrompt, 'No watermarks, no overlaid UI text, realistic materials and lighting.']
      .filter(Boolean)
      .join(' ');
  }

  return [
    presetPrompt,
    productContext,
    extra ? `Additional direction: ${extra}.` : '',
    'Do not alter the product identity, add watermarks, or overlay text.',
  ]
    .filter(Boolean)
    .join(' ');
}

export async function enhanceOrGenerateImage(
  input: EnhanceOrGenerateImageInput,
): Promise<EnhanceOrGenerateImageResult> {
  const cfg = getRuntimeConfig();
  if (!cfg.geminiApiKey) {
    throw AppError.serviceUnavailable(
      'Gemini image service is not configured. Missing environment variable: GEMINI_API_KEY.',
      'GEMINI_NOT_CONFIGURED',
    );
  }

  let sourceBuffer: Buffer | undefined;
  let sourceMimeType: string | undefined;
  let originalStoredUrl: string | null = null;
  let originalStoredKey: string | null = null;

  if (input.mode === 'enhance') {
    if (input.file) {
      sourceMimeType = assertValidImageBuffer(input.file.buffer, input.file.mimetype);
      sourceBuffer = input.file.buffer;
    } else if (input.imageUrl) {
      const trimmedUrl = input.imageUrl.trim();
      const lowerUrl = trimmedUrl.toLowerCase();
      if (lowerUrl.startsWith('/samples/') || lowerUrl.startsWith('data:image/svg+xml')) {
        throw new AppError({
          statusCode: 400,
          code: 'UNSUPPORTED_IMAGE_FORMAT',
          severity: 'warning',
          message:
            'SVG sample illustrations cannot be enhanced directly. Upload a JPEG, PNG, or WebP image or switch to Generate mode.',
          fieldErrors: {
            imageUrl: 'Upload a JPEG, PNG, or WebP image or use Generate mode.',
          },
        });
      }

      const localImage = await readLocalImageBuffer(trimmedUrl);
      if (localImage) {
        sourceBuffer = localImage.buffer;
        sourceMimeType = localImage.mimeType;
      } else {
        const fetched = await fetchSafeExternalImage(trimmedUrl);
        sourceBuffer = fetched.buffer;
        sourceMimeType = fetched.mimeType;
      }
    } else {
      throw AppError.badRequest(
        'Provide an image file upload or a public imageUrl for enhance mode.',
        { image: 'Source image is required when mode is "enhance".' },
      );
    }

    // Persist original image so UI can render before/after comparison reliably
    const originalSaved = await saveImage(sourceBuffer, sourceMimeType, { prefix: 'orig' });
    originalStoredUrl = originalSaved.url;
    originalStoredKey = originalSaved.storageKey;
  } else {
    if (!input.prompt?.trim() && !input.productName?.trim()) {
      throw AppError.badRequest(
        'Provide a prompt or productName when generating a new product image.',
        { prompt: 'Enter a prompt or product name to generate an image.' },
      );
    }
  }

  const promptText = buildImagePrompt(input);
  const contents =
    input.mode === 'enhance' && sourceBuffer && sourceMimeType
      ? [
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
        ]
      : promptText;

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
    throw mapGeminiError(err, 'image', model, 'GEMINI_IMAGE_MODEL');
  }

  if (!extracted) {
    throw AppError.badGateway(
      'Gemini did not return an image. Try adjusting your prompt or switching GEMINI_IMAGE_MODEL.',
      'GEMINI_NO_IMAGE_RETURNED',
    );
  }

  const enhancedSaved = await saveImage(extracted.buffer, extracted.mimeType, {
    prefix: input.mode === 'generate' ? 'gen' : 'enh',
  });

  return {
    originalUrl: originalStoredUrl ?? (input.imageUrl ? input.imageUrl : null),
    enhancedUrl: enhancedSaved.url,
    storageProvider: enhancedSaved.storageProvider,
    storageKey: originalStoredKey,
    enhancedStorageKey: enhancedSaved.storageKey,
    preset: input.preset,
    model,
    provider: 'gemini-image',
  };
}
