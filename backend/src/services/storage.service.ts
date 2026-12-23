import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import ImageKit, { toFile } from '@imagekit/nodejs';
import type {
  AllowedImageMimeType,
  OriginalImageStorageProvider,
  StorageProvider,
} from '../config/constants';
import { getImageKitMissingEnvVars, getRuntimeConfig } from '../config/env';
import { UploadedAssetModel } from '../models/uploadedAsset.model';
import { AppError } from '../utils/appError';
import { assertValidImageBuffer, getExtensionForMime } from '../utils/fileValidation';

export interface StoredImageResult {
  url: string;
  storageKey: string;
  storageProvider: StorageProvider;
}

const LOCAL_KEY_PATTERN = /^[a-zA-Z0-9._-]+$/;

function createImageKitClient(): ImageKit {
  const missing = getImageKitMissingEnvVars();
  if (missing.length > 0) {
    throw AppError.serviceUnavailable(
      `ImageKit storage is not configured. Missing environment variable(s): ${missing.join(', ')}.`,
      'STORAGE_NOT_CONFIGURED',
    );
  }
  const cfg = getRuntimeConfig();
  return new ImageKit({
    privateKey: cfg.imagekitPrivateKey,
  });
}

export async function ensureLocalUploadDir(): Promise<string> {
  const cfg = getRuntimeConfig();
  await fs.mkdir(cfg.localUploadDir, { recursive: true });
  return cfg.localUploadDir;
}

export async function saveImage(
  buffer: Buffer,
  declaredMimeType?: string,
  options?: { prefix?: string },
): Promise<StoredImageResult> {
  const detectedMime = assertValidImageBuffer(buffer, declaredMimeType);
  const ext = getExtensionForMime(detectedMime);
  const prefix = options?.prefix ? `${options.prefix.replace(/[^a-zA-Z0-9_-]/g, '')}-` : '';
  const filename = `${prefix}${crypto.randomUUID()}${ext}`;

  const cfg = getRuntimeConfig();

  if (cfg.storageProvider === 'imagekit') {
    const client = createImageKitClient();
    try {
      const uploadable = await toFile(buffer, filename, { type: detectedMime });
      const response = await client.files.upload({
        file: uploadable,
        fileName: filename,
        folder: cfg.imagekitFolder,
        useUniqueFileName: true,
      });

      if (!response.url || !response.fileId) {
        throw AppError.badGateway('ImageKit upload returned an incomplete response.', 'STORAGE_UPLOAD_FAILED');
      }

      return {
        url: response.url,
        storageKey: response.fileId,
        storageProvider: 'imagekit',
      };
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw AppError.badGateway('Failed to upload image to ImageKit.', 'STORAGE_UPLOAD_FAILED', err);
    }
  }

  // Local filesystem storage
  const dir = await ensureLocalUploadDir();
  const targetPath = path.join(dir, filename);
  await fs.writeFile(targetPath, buffer);

  return {
    url: `${cfg.publicBaseUrl}/uploads/${filename}`,
    storageKey: filename,
    storageProvider: 'local',
  };
}

export interface LocalImageBufferResult {
  buffer: Buffer;
  mimeType: AllowedImageMimeType;
  storageKey: string;
}

/**
 * Extracts a local upload filename if `urlOrPath` points to `/uploads/<key>`
 * or `${PUBLIC_BASE_URL}/uploads/<key>`. Returns `null` for non-local URLs.
 */
export function extractLocalUploadKey(urlOrPath: string): string | null {
  const trimmed = urlOrPath.trim();
  const cfg = getRuntimeConfig();

  let relativePath: string | null = null;
  if (trimmed.startsWith('/uploads/')) {
    relativePath = trimmed;
  } else if (trimmed.startsWith(`${cfg.publicBaseUrl}/uploads/`)) {
    relativePath = trimmed.slice(cfg.publicBaseUrl.length);
  } else {
    try {
      const parsed = new URL(trimmed);
      const base = new URL(cfg.publicBaseUrl);
      if (parsed.origin === base.origin && parsed.pathname.startsWith('/uploads/')) {
        relativePath = parsed.pathname;
      }
    } catch {
      return null;
    }
  }

  if (!relativePath) return null;
  // Strip any query/hash only if present
  const cleanPath = relativePath.split(/[?#]/)[0];
  const key = cleanPath.slice('/uploads/'.length);
  if (!key || !LOCAL_KEY_PATTERN.test(key) || key.includes('..') || key.includes('/') || key.includes('\\')) {
    throw AppError.badRequest('Invalid local upload path.', { imageUrl: 'Invalid upload file reference.' });
  }
  return key;
}

export async function readLocalImageBuffer(urlOrPath: string): Promise<LocalImageBufferResult | null> {
  const storageKey = extractLocalUploadKey(urlOrPath);
  if (!storageKey) return null;

  const cfg = getRuntimeConfig();
  const uploadDir = path.resolve(cfg.localUploadDir);
  const fullPath = path.resolve(uploadDir, storageKey);
  if (!fullPath.startsWith(uploadDir + path.sep)) {
    throw AppError.badRequest('Invalid local upload path.', { imageUrl: 'Invalid upload file reference.' });
  }

  let buffer: Buffer;
  try {
    buffer = await fs.readFile(fullPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      throw AppError.notFound('The referenced local image file could not be found.', 'IMAGE_NOT_FOUND');
    }
    throw AppError.badGateway('Unable to read the referenced local image file.', 'IMAGE_READ_FAILED', err);
  }

  const mimeType = assertValidImageBuffer(buffer);
  return { buffer, mimeType, storageKey };
}

export async function deleteImageBestEffort(
  storageKey?: string | null,
  storageProvider?: OriginalImageStorageProvider | StorageProvider | null,
): Promise<void> {
  if (!storageKey || storageProvider === 'external') return;

  const cfg = getRuntimeConfig();
  const provider: StorageProvider = storageProvider ?? cfg.storageProvider;

  if (provider === 'imagekit') {
    if (!cfg.imagekitConfigured) return;
    try {
      const client = createImageKitClient();
      await client.files.delete(storageKey);
    } catch {
      // Best-effort cleanup: ignore missing remote files or transient errors
    }
    await UploadedAssetModel.deleteOne({ storageKey, provider: 'imagekit' }).catch(() => undefined);
    return;
  }

  // Local cleanup with strict path-traversal guard
  if (!LOCAL_KEY_PATTERN.test(storageKey) || storageKey.includes('..')) {
    return;
  }
  const uploadDir = path.resolve(cfg.localUploadDir);
  const fullPath = path.resolve(uploadDir, storageKey);
  if (!fullPath.startsWith(uploadDir + path.sep)) {
    return;
  }
  try {
    await fs.unlink(fullPath);
  } catch {
    // Ignore ENOENT or cleanup errors
  }
  await UploadedAssetModel.deleteOne({ storageKey, provider: 'local' }).catch(() => undefined);
}
