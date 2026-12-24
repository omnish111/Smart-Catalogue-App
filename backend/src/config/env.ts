import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';
import { STORAGE_PROVIDERS, type StorageProvider } from './constants';

if (process.env.NODE_ENV !== 'test') {
  dotenv.config({ path: path.resolve(process.cwd(), '.env') });
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  PUBLIC_BASE_URL: z.string().optional(),

  MONGODB_URI: z.string().default('mongodb://127.0.0.1:27017/catalogue_app'),
  MONGODB_TEST_URI: z.string().optional(),

  JWT_SECRET: z.string().min(16).optional(),
  JWT_EXPIRES_IN: z.string().default('7d'),

  STORAGE_PROVIDER: z.enum(STORAGE_PROVIDERS).default('local'),
  LOCAL_UPLOAD_DIR: z.string().default('uploads'),

  IMAGEKIT_PUBLIC_KEY: z.string().optional(),
  IMAGEKIT_PRIVATE_KEY: z.string().optional(),
  IMAGEKIT_URL_ENDPOINT: z.string().optional(),
  IMAGEKIT_FOLDER: z.string().default('/catalogue-app'),

  GEMINI_API_KEY: z.string().optional(),
  GEMINI_IMAGE_MODEL: z.string().default('gemini-nano-banana-2.1'),
  GEMINI_TEXT_MODEL: z.string().default('gemini-3.8-flash'),

  CLOUDFLARE_ACCOUNT_ID: z.string().optional(),
  CLOUDFLARE_API_TOKEN: z.string().optional(),
  CLOUDFLARE_IMAGE_MODEL: z.string().default('@cf/black-forest-labs/flux-2-klein-4b'),

  AZURE_TRANSLATOR_KEY: z.string().optional(),
  AZURE_TRANSLATOR_REGION: z.string().optional(),
  AZURE_TRANSLATOR_ENDPOINT: z.string().default('https://api.cognitive.microsofttranslator.com'),

  SEED_ADMIN_NAME: z.string().optional(),
  SEED_ADMIN_EMAIL: z.string().optional(),
  SEED_ADMIN_PASSWORD: z.string().optional(),
  SEED_USER_NAME: z.string().optional(),
  SEED_USER_EMAIL: z.string().optional(),
  SEED_USER_PASSWORD: z.string().optional(),
});

function nonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
  throw new Error(`Invalid environment configuration: ${details}`);
}

const raw = parsed.data;

if (raw.NODE_ENV === 'production') {
  const secret = nonEmpty(raw.JWT_SECRET);
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET must be set and at least 32 characters long in production.');
  }
}

export const env = {
  NODE_ENV: raw.NODE_ENV,
  isProduction: raw.NODE_ENV === 'production',
  isTest: raw.NODE_ENV === 'test',
  PORT: raw.PORT,
  CORS_ORIGIN: raw.CORS_ORIGIN,
  corsOrigins: raw.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  PUBLIC_BASE_URL: nonEmpty(raw.PUBLIC_BASE_URL) ?? `http://localhost:${raw.PORT}`,

  MONGODB_URI: raw.MONGODB_URI,
  MONGODB_TEST_URI: nonEmpty(raw.MONGODB_TEST_URI),

  JWT_SECRET:
    nonEmpty(raw.JWT_SECRET) ??
    (raw.NODE_ENV === 'test'
      ? 'test-only-jwt-secret-key-at-least-32-chars'
      : 'dev-only-jwt-secret-change-in-production-32ch'),
  JWT_EXPIRES_IN: raw.JWT_EXPIRES_IN,

  STORAGE_PROVIDER: raw.STORAGE_PROVIDER as StorageProvider,
  LOCAL_UPLOAD_DIR: path.resolve(process.cwd(), raw.LOCAL_UPLOAD_DIR),

  IMAGEKIT_PUBLIC_KEY: nonEmpty(raw.IMAGEKIT_PUBLIC_KEY),
  IMAGEKIT_PRIVATE_KEY: nonEmpty(raw.IMAGEKIT_PRIVATE_KEY),
  IMAGEKIT_URL_ENDPOINT: nonEmpty(raw.IMAGEKIT_URL_ENDPOINT),
  IMAGEKIT_FOLDER: raw.IMAGEKIT_FOLDER,

  GEMINI_API_KEY: nonEmpty(raw.GEMINI_API_KEY),
  GEMINI_IMAGE_MODEL: nonEmpty(raw.GEMINI_IMAGE_MODEL) ?? 'gemini-nano-banana-2.1',
  GEMINI_TEXT_MODEL: nonEmpty(raw.GEMINI_TEXT_MODEL) ?? 'gemini-3.8-flash',

  CLOUDFLARE_ACCOUNT_ID: nonEmpty(raw.CLOUDFLARE_ACCOUNT_ID),
  CLOUDFLARE_API_TOKEN: nonEmpty(raw.CLOUDFLARE_API_TOKEN),
  CLOUDFLARE_IMAGE_MODEL:
    nonEmpty(raw.CLOUDFLARE_IMAGE_MODEL) ?? '@cf/black-forest-labs/flux-2-klein-4b',

  AZURE_TRANSLATOR_KEY: nonEmpty(raw.AZURE_TRANSLATOR_KEY),
  AZURE_TRANSLATOR_REGION: nonEmpty(raw.AZURE_TRANSLATOR_REGION),
  AZURE_TRANSLATOR_ENDPOINT:
    nonEmpty(raw.AZURE_TRANSLATOR_ENDPOINT) ?? 'https://api.cognitive.microsofttranslator.com',

  SEED_ADMIN_NAME: nonEmpty(raw.SEED_ADMIN_NAME),
  SEED_ADMIN_EMAIL: nonEmpty(raw.SEED_ADMIN_EMAIL),
  SEED_ADMIN_PASSWORD: nonEmpty(raw.SEED_ADMIN_PASSWORD),
  SEED_USER_NAME: nonEmpty(raw.SEED_USER_NAME),
  SEED_USER_EMAIL: nonEmpty(raw.SEED_USER_EMAIL),
  SEED_USER_PASSWORD: nonEmpty(raw.SEED_USER_PASSWORD),
};

export function getImageKitMissingEnvVars(): string[] {
  const missing: string[] = [];
  if (!nonEmpty(process.env.IMAGEKIT_PUBLIC_KEY)) missing.push('IMAGEKIT_PUBLIC_KEY');
  if (!nonEmpty(process.env.IMAGEKIT_PRIVATE_KEY)) missing.push('IMAGEKIT_PRIVATE_KEY');
  if (!nonEmpty(process.env.IMAGEKIT_URL_ENDPOINT)) missing.push('IMAGEKIT_URL_ENDPOINT');
  return missing;
}

export function getRuntimeConfig() {
  // Read live process.env for integration keys so tests can toggle them dynamically without re-importing.
  const storageProviderRaw = nonEmpty(process.env.STORAGE_PROVIDER);
  const storageProvider: StorageProvider =
    storageProviderRaw === 'imagekit' ? 'imagekit' : storageProviderRaw === 'local' ? 'local' : env.STORAGE_PROVIDER;

  const geminiApiKey = nonEmpty(process.env.GEMINI_API_KEY);
  const geminiImageModel = nonEmpty(process.env.GEMINI_IMAGE_MODEL) ?? env.GEMINI_IMAGE_MODEL;
  const geminiTextModel = nonEmpty(process.env.GEMINI_TEXT_MODEL) ?? env.GEMINI_TEXT_MODEL;
  const cloudflareAccountId = nonEmpty(process.env.CLOUDFLARE_ACCOUNT_ID);
  const cloudflareApiToken = nonEmpty(process.env.CLOUDFLARE_API_TOKEN);
  const cloudflareImageModel =
    nonEmpty(process.env.CLOUDFLARE_IMAGE_MODEL) ?? env.CLOUDFLARE_IMAGE_MODEL;
  const azureTranslatorKey = nonEmpty(process.env.AZURE_TRANSLATOR_KEY);
  const azureTranslatorRegion = nonEmpty(process.env.AZURE_TRANSLATOR_REGION);
  const azureTranslatorEndpoint = (
    nonEmpty(process.env.AZURE_TRANSLATOR_ENDPOINT) ?? env.AZURE_TRANSLATOR_ENDPOINT
  ).replace(/\/+$/, '');

  const imagekitPublicKey = nonEmpty(process.env.IMAGEKIT_PUBLIC_KEY);
  const imagekitPrivateKey = nonEmpty(process.env.IMAGEKIT_PRIVATE_KEY);
  const imagekitUrlEndpoint = nonEmpty(process.env.IMAGEKIT_URL_ENDPOINT);
  const imagekitFolder = nonEmpty(process.env.IMAGEKIT_FOLDER) ?? env.IMAGEKIT_FOLDER;

  const publicBaseUrl = nonEmpty(process.env.PUBLIC_BASE_URL) ?? env.PUBLIC_BASE_URL;

  return {
    storageProvider,
    localUploadDir: env.LOCAL_UPLOAD_DIR,
    publicBaseUrl: publicBaseUrl.replace(/\/+$/, ''),
    geminiApiKey,
    geminiImageModel,
    geminiTextModel,
    cloudflareAccountId,
    cloudflareApiToken,
    cloudflareImageModel,
    azureTranslatorKey,
    azureTranslatorRegion,
    azureTranslatorEndpoint,
    imagekitPublicKey,
    imagekitPrivateKey,
    imagekitUrlEndpoint,
    imagekitFolder,
    imagekitConfigured: Boolean(imagekitPublicKey && imagekitPrivateKey && imagekitUrlEndpoint),
  };
}

export function getIntegrationStatus() {
  const cfg = getRuntimeConfig();
  return {
    storageProvider: cfg.storageProvider,
    integrations: {
      geminiImage: {
        configured: Boolean(cfg.cloudflareAccountId && cfg.cloudflareApiToken),
        model: cfg.cloudflareImageModel,
      },
      cloudflareImage: {
        configured: Boolean(cfg.cloudflareAccountId && cfg.cloudflareApiToken),
        model: cfg.cloudflareImageModel,
      },
      geminiText: {
        configured: Boolean(cfg.geminiApiKey),
        model: cfg.geminiTextModel,
      },
      azureTranslator: {
        configured: Boolean(cfg.azureTranslatorKey),
      },
      imagekit: {
        configured: cfg.imagekitConfigured,
      },
    },
  };
}
