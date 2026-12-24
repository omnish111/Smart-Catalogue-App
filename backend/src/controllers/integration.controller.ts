import type { Request, Response } from 'express';
import type {
  AllowedLanguageCode,
  DescriptionLength,
  DescriptionTone,
  EnhanceMode,
  EnhancePreset,
  ProductGender,
} from '../config/constants';
import { UploadedAssetModel } from '../models/uploadedAsset.model';
import { enhanceImageSchema } from '../schemas/integration.schema';
import { enhanceImageWithCloudflare } from '../services/cloudflareImage.service';
import { generateProductDescription } from '../services/geminiText.service';
import { translateContent } from '../services/translate.service';
import { AppError } from '../utils/appError';
import { asyncHandler } from '../utils/asyncHandler';

export const handleEnhanceImage = asyncHandler(async (req: Request, res: Response) => {
  const user = req.user;
  if (!user) throw AppError.unauthorized();

  const parsed = enhanceImageSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.length > 0 ? issue.path.join('.') : '_root';
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    throw AppError.badRequest(
      parsed.error.issues[0]?.message ?? 'Invalid image enhancement parameters.',
      fieldErrors,
      'VALIDATION_ERROR',
    );
  }

  const imageUrl = parsed.data.imageUrl || undefined;
  if (!req.file && !imageUrl) {
    throw AppError.badRequest('Please upload image', { image: 'Please upload image' }, 'IMAGE_REQUIRED');
  }

  const result = await enhanceImageWithCloudflare({
    mode: parsed.data.mode as EnhanceMode,
    file: req.file ? { buffer: req.file.buffer, mimetype: req.file.mimetype } : undefined,
    imageUrl,
    preset: (parsed.data.preset ?? null) as EnhancePreset | null,
    prompt: parsed.data.prompt || undefined,
    productName: parsed.data.productName || undefined,
    category: parsed.data.category || undefined,
  });

  // Record upload provenance so only the owning user (or admin) can attach these keys to products
  const assetRecords = [
    {
      storageKey: result.enhancedStorageKey,
      provider: result.storageProvider,
      ownerId: user._id,
      url: result.enhancedUrl,
    },
  ];
  if (result.storageKey && result.originalUrl) {
    assetRecords.push({
      storageKey: result.storageKey,
      provider: result.storageProvider,
      ownerId: user._id,
      url: result.originalUrl,
    });
  }
  await UploadedAssetModel.insertMany(assetRecords, { ordered: false }).catch(() => undefined);

  res.status(200).json(result);
});

export const handleGenerateDescription = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as {
    name?: string;
    gender?: ProductGender;
    material?: string;
    category?: string;
    imageUrl?: string;
    keyFeatures?: string | string[];
    tone: DescriptionTone;
    length: DescriptionLength;
    language: AllowedLanguageCode;
  };

  const result = await generateProductDescription(body);
  res.status(200).json(result);
});

export const handleTranslate = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as {
    text?: string;
    name?: string;
    description?: string;
    sourceLang?: AllowedLanguageCode;
    targetLang: AllowedLanguageCode;
  };

  const result = await translateContent(body);
  res.status(200).json(result);
});
