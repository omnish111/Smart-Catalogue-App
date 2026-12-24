import type { EnhanceMode, EnhancePreset, StorageProvider } from '../config/constants';
import { getRuntimeConfig } from '../config/env';
import { AppError } from '../utils/appError';
import { assertValidImageBuffer } from '../utils/fileValidation';
import { fetchSafeExternalImage } from '../utils/ssrf';
import { buildImagePrompt } from './geminiImage.service';
import { readLocalImageBuffer, saveImage } from './storage.service';

const CLOUDFLARE_TIMEOUT_MS = 60000;

export interface CloudflareEnhanceImageInput {
  mode: EnhanceMode;
  file?: { buffer: Buffer; mimetype: string };
  imageUrl?: string;
  preset?: EnhancePreset | null;
  prompt?: string;
  productName?: string;
  category?: string;
}

export interface CloudflareEnhanceImageResult {
  originalUrl: string;
  enhancedUrl: string;
  storageProvider: StorageProvider;
  storageKey: string;
  enhancedStorageKey: string;
  preset: EnhancePreset | null;
  model: string;
  provider: 'cloudflare-workers-ai';
}

interface CloudflareAiErrorBody {
  success?: boolean;
  errors?: Array<{ code?: number; message?: string }>;
  result?: { image?: string };
}

function detectImageMime(buffer: Buffer): string {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'image/png';
  }
  return 'image/jpeg';
}

export async function enhanceImageWithCloudflare(
  input: CloudflareEnhanceImageInput,
): Promise<CloudflareEnhanceImageResult> {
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
  const missing: string[] = [];
  if (!cfg.cloudflareAccountId) missing.push('CLOUDFLARE_ACCOUNT_ID');
  if (!cfg.cloudflareApiToken) missing.push('CLOUDFLARE_API_TOKEN');
  if (missing.length > 0) {
    throw AppError.serviceUnavailable(
      'Failed to enhance image. Service is not configured.',
      'CLOUDFLARE_NOT_CONFIGURED',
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

  // Always builds a valid enhancement prompt even when user leaves Art Direction & Preset empty
  const promptText = buildImagePrompt({
    mode: 'enhance',
    preset: input.preset ?? null,
    prompt: input.prompt,
    productName: input.productName,
    category: input.category,
  });

  const model = cfg.cloudflareImageModel;
  const endpointUrl = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfg.cloudflareAccountId!)}/ai/run/${model}`;
  const ext = sourceMimeType === 'image/png' ? 'png' : 'jpg';

  const formData = new FormData();
  formData.append('prompt', promptText);
  formData.append(
    'input_image_0',
    new Blob([new Uint8Array(sourceBuffer)], { type: sourceMimeType }),
    `product.${ext}`,
  );

  let response: Response;
  try {
    response = await fetch(endpointUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.cloudflareApiToken!}`,
      },
      body: formData,
      signal: AbortSignal.timeout(CLOUDFLARE_TIMEOUT_MS),
    });
  } catch (err) {
    if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      throw AppError.gatewayTimeout('Failed to enhance image. Please try again.');
    }
    throw AppError.badGateway('Failed to enhance image.', 'CLOUDFLARE_NETWORK_ERROR');
  }

  const contentType = response.headers.get('content-type') || '';

  if (!response.ok) {
    if (response.status === 429) {
      throw AppError.tooManyRequests(
        'Too many requests. Please wait a moment and try again.',
        'CLOUDFLARE_RATE_LIMITED',
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw AppError.badGateway('Failed to enhance image.', 'CLOUDFLARE_AUTH_ERROR');
    }
    throw AppError.badGateway('Failed to enhance image.', 'CLOUDFLARE_UPSTREAM_ERROR');
  }

  let outputBuffer: Buffer;
  let outputMime: string;

  if (contentType.startsWith('image/')) {
    outputBuffer = Buffer.from(await response.arrayBuffer());
    outputMime = contentType.split(';')[0].trim() || detectImageMime(outputBuffer);
  } else {
    let payload: CloudflareAiErrorBody | null = null;
    try {
      payload = (await response.json()) as CloudflareAiErrorBody;
    } catch {
      payload = null;
    }
    const base64Image = payload?.result?.image;
    if (!base64Image || typeof base64Image !== 'string') {
      throw AppError.badGateway('Failed to enhance image.', 'CLOUDFLARE_NO_IMAGE_RETURNED');
    }
    outputBuffer = Buffer.from(base64Image, 'base64');
    outputMime = detectImageMime(outputBuffer);
  }

  const enhancedSaved = await saveImage(outputBuffer, outputMime, { prefix: 'enh' });

  return {
    originalUrl: originalSaved.url,
    enhancedUrl: enhancedSaved.url,
    storageProvider: enhancedSaved.storageProvider,
    storageKey: originalSaved.storageKey,
    enhancedStorageKey: enhancedSaved.storageKey,
    preset: input.preset ?? null,
    model,
    provider: 'cloudflare-workers-ai',
  };
}
