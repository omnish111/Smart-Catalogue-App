import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mockGenerateContent = vi.fn();

vi.mock('@google/genai', () => {
  return {
    GoogleGenAI: class MockGoogleGenAI {
      models = {
        generateContent: mockGenerateContent,
      };
    },
    Type: {
      OBJECT: 'OBJECT',
      STRING: 'STRING',
      ARRAY: 'ARRAY',
    },
  };
});

import { createApp } from '../src/app';
import { UserModel } from '../src/models/user.model';

const app = createApp();

const TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63f8cfc0f01f00050001ff89993d1d0000000049454e44ae426082',
  'hex',
);

async function loginUser() {
  const email = `int-${Date.now()}-${Math.random()}@example.com`;
  const password = 'Password123!';
  const passwordHash = await bcrypt.hash(password, 4);
  await UserModel.create({ name: 'Integration User', email, passwordHash, role: 'user', isActive: true });
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email, password });
  return agent;
}

describe('Third-Party Integrations (Gemini Image, Gemini Text, Google Translate v2, ImageKit)', () => {
  afterEach(() => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_TRANSLATE_API_KEY;
    delete process.env.STORAGE_PROVIDER;
    delete process.env.IMAGEKIT_PUBLIC_KEY;
    delete process.env.IMAGEKIT_PRIVATE_KEY;
    delete process.env.IMAGEKIT_URL_ENDPOINT;
    mockGenerateContent.mockReset();
    vi.restoreAllMocks();
  });

  it('returns 503 warnings naming missing env vars when credentials are unset', async () => {
    const agent = await loginUser();

    const imgRes = await agent.post('/api/integrations/enhance-image').send({
      mode: 'generate',
      productName: 'Minimalist Vase',
    });
    expect(imgRes.status).toBe(503);
    expect(imgRes.body.error.severity).toBe('warning');
    expect(imgRes.body.error.message).toContain('GEMINI_API_KEY');

    const txtRes = await agent.post('/api/integrations/generate-description').send({
      name: 'Minimalist Vase',
    });
    expect(txtRes.status).toBe(503);
    expect(txtRes.body.error.severity).toBe('warning');
    expect(txtRes.body.error.message).toContain('GEMINI_API_KEY');

    const trRes = await agent.post('/api/integrations/translate').send({
      text: 'Hello world',
      targetLang: 'hi',
    });
    expect(trRes.status).toBe(503);
    expect(trRes.body.error.severity).toBe('warning');
    expect(trRes.body.error.message).toContain('GOOGLE_TRANSLATE_API_KEY');

    process.env.STORAGE_PROVIDER = 'imagekit';
    const ikRes = await agent
      .post('/api/products/upload-image')
      .attach('image', TINY_PNG, { filename: 'test.png', contentType: 'image/png' });
    expect(ikRes.status).toBe(503);
    expect(ikRes.body.error.severity).toBe('warning');
    expect(ikRes.body.error.message).toContain('IMAGEKIT_PUBLIC_KEY');
  });

  it('rejects unsupported translation languages with 400', async () => {
    const agent = await loginUser();

    const badTarget = await agent.post('/api/integrations/translate').send({
      text: 'Hello',
      targetLang: 'ja',
    });
    expect(badTarget.status).toBe(400);

    const badSource = await agent.post('/api/integrations/translate').send({
      text: 'Hello',
      sourceLang: 'de',
      targetLang: 'es',
    });
    expect(badSource.status).toBe(400);

    const badDescLang = await agent.post('/api/integrations/generate-description').send({
      name: 'Kettle',
      language: 'pt',
    });
    expect(badDescLang.status).toBe(400);
  });

  it('enhances uploaded image and generates studio image with Gemini Image API', async () => {
    process.env.GEMINI_API_KEY = 'fake-test-key';
    const agent = await loginUser();

    mockGenerateContent.mockResolvedValue({
      candidates: [
        {
          content: {
            parts: [
              {
                inlineData: {
                  mimeType: 'image/png',
                  data: TINY_PNG.toString('base64'),
                },
              },
            ],
          },
        },
      ],
    });

    const enhRes = await agent
      .post('/api/integrations/enhance-image')
      .field('mode', 'enhance')
      .field('preset', 'clean_white_bg')
      .attach('image', TINY_PNG, { filename: 'product.png', contentType: 'image/png' });

    expect(enhRes.status).toBe(200);
    expect(enhRes.body).toMatchObject({
      storageProvider: 'local',
      preset: 'clean_white_bg',
      provider: 'gemini-image',
      model: 'gemini-nano-banana-2.1',
    });
    expect(enhRes.body.originalUrl).toContain('/uploads/');
    expect(enhRes.body.enhancedUrl).toContain('/uploads/');
    expect(enhRes.body.storageKey).toBeTruthy();
    expect(enhRes.body.enhancedStorageKey).toBeTruthy();

    const genRes = await agent.post('/api/integrations/enhance-image').send({
      mode: 'generate',
      productName: 'Oak Desk Clock',
      category: 'Home',
      preset: 'studio_lighting',
    });
    expect(genRes.status).toBe(200);
    expect(genRes.body.originalUrl).toBeNull();
    expect(genRes.body.enhancedUrl).toContain('/uploads/');
  });

  it('enhances a local /uploads/ image from disk and rejects /samples/ or SVG data URLs with 400 warning', async () => {
    process.env.GEMINI_API_KEY = 'fake-test-key';
    const agent = await loginUser();

    const uploaded = await agent
      .post('/api/products/upload-image')
      .attach('image', TINY_PNG, { filename: 'local-source.png', contentType: 'image/png' });
    expect(uploaded.status).toBe(200);

    mockGenerateContent.mockResolvedValue({
      candidates: [
        {
          content: {
            parts: [
              {
                inlineData: {
                  mimeType: 'image/png',
                  data: TINY_PNG.toString('base64'),
                },
              },
            ],
          },
        },
      ],
    });

    const localEnh = await agent.post('/api/integrations/enhance-image').send({
      mode: 'enhance',
      imageUrl: uploaded.body.url,
      preset: 'sharp_ecommerce',
    });
    expect(localEnh.status).toBe(200);
    expect(localEnh.body.enhancedUrl).toContain('/uploads/');
    expect(localEnh.body.originalUrl).toContain('/uploads/');
    expect(localEnh.body.provider).toBe('gemini-image');

    const sampleReject = await agent.post('/api/integrations/enhance-image').send({
      mode: 'enhance',
      imageUrl: '/samples/wireless-headphones.svg',
      preset: 'studio_lighting',
    });
    expect(sampleReject.status).toBe(400);
    expect(sampleReject.body.error.code).toBe('UNSUPPORTED_IMAGE_FORMAT');
    expect(sampleReject.body.error.severity).toBe('warning');

    const dataSvgReject = await agent.post('/api/integrations/enhance-image').send({
      mode: 'enhance',
      imageUrl: 'data:image/svg+xml;utf8,%3Csvg%3E%3C/svg%3E',
      preset: 'studio_lighting',
    });
    expect(dataSvgReject.status).toBe(400);
    expect(dataSvgReject.body.error.code).toBe('UNSUPPORTED_IMAGE_FORMAT');
    expect(dataSvgReject.body.error.severity).toBe('warning');
  });

  it('generates structured description and tags via Gemini Text API', async () => {
    process.env.GEMINI_API_KEY = 'fake-test-key';
    const agent = await loginUser();

    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({
        description: 'A refined ceramic mug designed for unhurried mornings.',
        suggestedTags: ['Ceramic', 'Mug', 'Minimalist', 'Kitchen'],
      }),
    });

    const res = await agent.post('/api/integrations/generate-description').send({
      name: 'Studio Ceramic Mug',
      category: 'Kitchen',
      tone: 'luxury',
      length: 'short',
      language: 'en',
    });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      description: 'A refined ceramic mug designed for unhurried mornings.',
      suggestedTags: ['ceramic', 'mug', 'minimalist', 'kitchen'],
      model: 'gemini-3.8-flash',
      provider: 'gemini-text',
    });
  });

  it('translates name and description via Google Cloud Translation v2 POST with header key', async () => {
    process.env.GOOGLE_TRANSLATE_API_KEY = 'fake-translate-key';
    const agent = await loginUser();

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            translations: [
              { translatedText: 'Taza de cerámica', detectedSourceLanguage: 'en' },
              { translatedText: 'Hecha a mano.', detectedSourceLanguage: 'en' },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const res = await agent.post('/api/integrations/translate').send({
      name: 'Ceramic Mug',
      description: 'Handcrafted.',
      sourceLang: 'en',
      targetLang: 'es',
    });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      sourceLang: 'en',
      targetLang: 'es',
      languageName: 'Spanish',
      translatedName: 'Taza de cerámica',
      translatedDescription: 'Hecha a mano.',
      provider: 'google-translate-v2',
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toBe('https://translation.googleapis.com/language/translate/v2');
    expect((init?.headers as Record<string, string>)['x-goog-api-key']).toBe('fake-translate-key');
  });
});
