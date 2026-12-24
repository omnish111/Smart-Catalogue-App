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

const TINY_JPG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
  Buffer.from('JFIF\0\x01\x01\x00\x00\x01\x00\x01\x00\x00', 'binary'),
]);

async function loginUser() {
  const email = `int-${Date.now()}-${Math.random()}@example.com`;
  const password = 'Password123!';
  const passwordHash = await bcrypt.hash(password, 4);
  await UserModel.create({ name: 'Integration User', email, passwordHash, role: 'user', isActive: true });
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email, password });
  return agent;
}

describe('Third-Party Integrations (Cloudflare Workers AI Image, Gemini Text, Azure Translator v3, ImageKit)', () => {
  afterEach(() => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
    delete process.env.CLOUDFLARE_API_TOKEN;
    delete process.env.CLOUDFLARE_IMAGE_MODEL;
    delete process.env.AZURE_TRANSLATOR_KEY;
    delete process.env.AZURE_TRANSLATOR_REGION;
    delete process.env.AZURE_TRANSLATOR_ENDPOINT;
    delete process.env.STORAGE_PROVIDER;
    delete process.env.IMAGEKIT_PUBLIC_KEY;
    delete process.env.IMAGEKIT_PRIVATE_KEY;
    delete process.env.IMAGEKIT_URL_ENDPOINT;
    mockGenerateContent.mockReset();
    vi.restoreAllMocks();
  });

  it('returns 503 warnings naming missing env vars when credentials are unset', async () => {
    const agent = await loginUser();

    const imgRes = await agent
      .post('/api/integrations/enhance-image')
      .attach('image', TINY_PNG, { filename: 'product.png', contentType: 'image/png' });
    expect(imgRes.status).toBe(503);
    expect(imgRes.body.error.severity).toBe('warning');
    expect(imgRes.body.error.message).toBe('Failed to enhance image. Service is not configured.');

    const txtRes = await agent.post('/api/integrations/generate-description').send({
      name: 'Cotton Kurta',
    });
    expect(txtRes.status).toBe(503);
    expect(txtRes.body.error.severity).toBe('warning');
    expect(txtRes.body.error.message).toBe('Failed to generate description. Service is not configured.');

    const trRes = await agent.post('/api/integrations/translate').send({
      text: 'Hello world',
      targetLang: 'hi',
    });
    expect(trRes.status).toBe(503);
    expect(trRes.body.error.severity).toBe('warning');
    expect(trRes.body.error.message).toContain('AZURE_TRANSLATOR_KEY');

    process.env.STORAGE_PROVIDER = 'imagekit';
    const ikRes = await agent
      .post('/api/products/upload-image')
      .attach('image', TINY_PNG, { filename: 'test.png', contentType: 'image/png' });
    expect(ikRes.status).toBe(503);
    expect(ikRes.body.error.severity).toBe('warning');
    expect(ikRes.body.error.message).toContain('IMAGEKIT_PUBLIC_KEY');
  });

  it('strictly allows only en, gu, hi, es, fr and rejects unsupported translation languages with 400', async () => {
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
      name: 'Cotton Shirt',
      language: 'pt',
    });
    expect(badDescLang.status).toBe(400);

    process.env.AZURE_TRANSLATOR_KEY = 'fake-azure-key';
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const target = new URL(String(url)).searchParams.get('to') ?? 'en';
      return new Response(JSON.stringify([{ translations: [{ text: `ok-${target}`, to: target }] }]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    for (const lang of ['en', 'gu', 'hi', 'es', 'fr']) {
      const okRes = await agent.post('/api/integrations/translate').send({
        text: 'Cotton Shirt',
        targetLang: lang,
      });
      expect(okRes.status, `Expected 200 for allowed language ${lang}`).toBe(200);
      expect(okRes.body.targetLang).toBe(lang);
    }
    expect(fetchSpy).toHaveBeenCalledTimes(5);
  });

  it('enforces upload-only enhance-image with Cloudflare Workers AI, including empty-prompt and optional/null preset', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'fake-account-id';
    process.env.CLOUDFLARE_API_TOKEN = 'fake-cf-token';
    const agent = await loginUser();

    // mode: 'generate' is rejected with 400
    const genRejected = await agent.post('/api/integrations/enhance-image').send({
      mode: 'generate',
      productName: 'Cotton Kurta',
      category: 'Shirt',
      preset: 'studio_lighting',
    });
    expect(genRejected.status).toBe(400);

    // Missing image (no req.file and no imageUrl) returns 400 "Please upload image"
    const missingImg = await agent.post('/api/integrations/enhance-image').send({
      preset: 'studio_lighting',
      prompt: 'Soft natural studio lighting',
    });
    expect(missingImg.status).toBe(400);
    expect(missingImg.body.error.message).toContain('Please upload image');

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(
        JSON.stringify({
          success: true,
          result: { image: TINY_JPG.toString('base64') },
          errors: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    // Works with preset selected
    const withPreset = await agent
      .post('/api/integrations/enhance-image')
      .field('mode', 'enhance')
      .field('preset', 'clean_white_bg')
      .attach('image', TINY_PNG, { filename: 'product.png', contentType: 'image/png' });

    expect(withPreset.status).toBe(200);
    expect(withPreset.body).toMatchObject({
      storageProvider: 'local',
      preset: 'clean_white_bg',
      provider: 'cloudflare-workers-ai',
      model: '@cf/black-forest-labs/flux-2-klein-4b',
    });
    expect(withPreset.body.originalUrl).toContain('/uploads/');
    expect(withPreset.body.enhancedUrl).toContain('/uploads/');
    expect(withPreset.body.storageKey).toBeTruthy();
    expect(withPreset.body.enhancedStorageKey).toBeTruthy();

    // Works with BOTH preset omitted AND prompt omitted (uses default baseline enhance prompt!)
    const noPresetNoPrompt = await agent
      .post('/api/integrations/enhance-image')
      .attach('image', TINY_JPG, { filename: 'shirt.jpg', contentType: 'image/jpeg' });

    expect(noPresetNoPrompt.status).toBe(200);
    expect(noPresetNoPrompt.body.preset).toBeNull();
    expect(noPresetNoPrompt.body.provider).toBe('cloudflare-workers-ai');
    expect(noPresetNoPrompt.body.enhancedUrl).toContain('/uploads/');

    // Works with preset explicitly null ("Select" active) + prompt via JSON + /uploads/ URL
    const uploaded = await agent
      .post('/api/products/upload-image')
      .attach('image', TINY_PNG, { filename: 'base.png', contentType: 'image/png' });
    expect(uploaded.status).toBe(200);

    const nullPresetJson = await agent.post('/api/integrations/enhance-image').send({
      imageUrl: uploaded.body.url,
      preset: null,
      prompt: 'True-to-life natural lighting',
    });
    expect(nullPresetJson.status).toBe(200);
    expect(nullPresetJson.body.preset).toBeNull();
    expect(nullPresetJson.body.enhancedUrl).toContain('/uploads/');
    expect(fetchSpy).toHaveBeenCalledTimes(3);

    // Assert exact prompt sent in each of the 3 cases
    const prompt1 = String((fetchSpy.mock.calls[0][1]?.body as FormData).get('prompt'));
    const prompt2 = String((fetchSpy.mock.calls[1][1]?.body as FormData).get('prompt'));
    const prompt3 = String((fetchSpy.mock.calls[2][1]?.body as FormData).get('prompt'));

    // 1. Preset selected without prompt -> strictly follows clean_white_bg preset
    expect(prompt1).toContain('STRICTLY remove the entire existing background');
    expect(prompt1).toContain('#FFFFFF');

    // 2. Neither preset nor prompt -> neutral enhance fallback only (no forced background preset)
    expect(prompt2).toContain('Professionally enhance this product photograph');
    expect(prompt2).not.toContain('#FFFFFF');
    expect(prompt2).not.toContain('lifestyle scene');

    // 3. No preset + custom prompt -> follows ONLY user prompt (no default preset injected)
    expect(prompt3.startsWith('True-to-life natural lighting')).toBe(true);
    expect(prompt3).not.toContain('STRICTLY');
    expect(prompt3).not.toContain('#FFFFFF');
    expect(prompt3).not.toContain('Professionally enhance');
  });

  it('enhances a local /uploads/ image from disk via Cloudflare and rejects /samples/ or SVG data URLs with 400 warning', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'fake-account-id';
    process.env.CLOUDFLARE_API_TOKEN = 'fake-cf-token';
    const agent = await loginUser();

    const uploaded = await agent
      .post('/api/products/upload-image')
      .attach('image', TINY_PNG, { filename: 'local-source.png', contentType: 'image/png' });
    expect(uploaded.status).toBe(200);

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          result: { image: TINY_JPG.toString('base64') },
          errors: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const localEnh = await agent.post('/api/integrations/enhance-image').send({
      mode: 'enhance',
      imageUrl: uploaded.body.url,
      preset: 'sharp_ecommerce',
    });
    expect(localEnh.status).toBe(200);
    expect(localEnh.body.enhancedUrl).toContain('/uploads/');
    expect(localEnh.body.originalUrl).toContain('/uploads/');
    expect(localEnh.body.provider).toBe('cloudflare-workers-ai');

    const sampleReject = await agent.post('/api/integrations/enhance-image').send({
      mode: 'enhance',
      imageUrl: '/samples/cotton-shirt.svg',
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

  it('generates English description <= 1000 chars with garment context and gracefully skips SVG images', async () => {
    process.env.GEMINI_API_KEY = 'fake-test-key';
    const agent = await loginUser();

    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        description: 'A breathable handwoven silk sari crafted for festive celebrations.',
        suggestedTags: ['Silk', 'Sari', 'Festive', 'Ethnic Wear'],
      }),
    });

    const res = await agent.post('/api/integrations/generate-description').send({
      name: 'Kanjeevaram Silk Sari',
      gender: 'Female',
      material: 'Silk',
      category: 'Saris',
      keyFeatures: 'Gold zari border, lightweight drape',
    });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      description: 'A breathable handwoven silk sari crafted for festive celebrations.',
      suggestedTags: ['silk', 'sari', 'festive', 'ethnic wear'],
      model: 'gemini-3.8-flash',
      provider: 'gemini-text',
    });

    // Prompt defaults to English, includes garment context, encourages original wording, and uses temperature for variety
    const firstCallArg = mockGenerateContent.mock.calls[0][0];
    const firstCallPrompt = JSON.stringify(firstCallArg);
    expect(firstCallPrompt).toContain('English');
    expect(firstCallPrompt).toContain('Female');
    expect(firstCallPrompt).toContain('Silk');
    expect(firstCallPrompt).toContain('ORIGINALITY & VARIETY');
    expect(firstCallPrompt).not.toContain('STRICT OUTPUT STRUCTURE');
    expect(firstCallArg.config?.temperature).toBe(0.9);

    // Enforces <= 1000 characters even if Gemini returns > 1000 chars
    const longText = 'Crafted from soft breathable cotton fabric for everyday comfort. '.repeat(25);
    expect(longText.length).toBeGreaterThan(1000);
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        description: longText,
        suggestedTags: ['cotton'],
      }),
    });

    const cappedRes = await agent.post('/api/integrations/generate-description').send({
      name: 'Everyday Cotton T-shirt',
      gender: 'Male',
      material: 'Cotton',
      category: 'T-shirt',
    });
    expect(cappedRes.status).toBe(200);
    expect(cappedRes.body.description.length).toBeLessThanOrEqual(1000);
    expect(cappedRes.body.description.length).toBeGreaterThan(0);

    // Gracefully skips /samples/*.svg and data:image/svg+xml without crashing when garment text context exists
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        description: 'Classic linen shirt tailored for warm weather.',
        suggestedTags: ['linen', 'shirt'],
      }),
    });
    const sampleSvgRes = await agent.post('/api/integrations/generate-description').send({
      name: 'Classic Linen Shirt',
      gender: 'Male',
      material: 'Linen',
      category: 'Shirt',
      imageUrl: '/samples/linen-shirt.svg',
    });
    expect(sampleSvgRes.status).toBe(200);
    expect(JSON.stringify(mockGenerateContent.mock.calls[2][0].contents)).not.toContain('inlineData');

    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        description: 'Soft cotton childwear set.',
        suggestedTags: ['cotton', 'childwear'],
      }),
    });
    const dataSvgRes = await agent.post('/api/integrations/generate-description').send({
      name: 'Kids Cotton Set',
      category: 'Childwear',
      imageUrl: 'data:image/svg+xml;utf8,%3Csvg%3E%3C/svg%3E',
    });
    expect(dataSvgRes.status).toBe(200);
    expect(JSON.stringify(mockGenerateContent.mock.calls[3][0].contents)).not.toContain('inlineData');

    // Works with an uploaded raster image even when name is omitted
    const uploaded = await agent
      .post('/api/products/upload-image')
      .attach('image', TINY_PNG, { filename: 'garment.png', contentType: 'image/png' });
    expect(uploaded.status).toBe(200);

    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        description: 'Tailored cotton garment.',
        suggestedTags: ['cotton'],
      }),
    });
    const imageOnlyRes = await agent.post('/api/integrations/generate-description').send({
      imageUrl: uploaded.body.url,
    });
    expect(imageOnlyRes.status).toBe(200);

    // Rejects completely empty request with 400
    const emptyRes = await agent.post('/api/integrations/generate-description').send({});
    expect(emptyRes.status).toBe(400);
  });

  it('returns clear GEMINI_MODEL_NOT_FOUND error when a configured model returns 404', async () => {
    process.env.GEMINI_API_KEY = 'fake-test-key';
    process.env.GEMINI_TEXT_MODEL = 'gemini-1.5-flash';
    const agent = await loginUser();

    const notFoundErr = Object.assign(new Error('models/gemini-1.5-flash is not found'), {
      status: 404,
    });
    mockGenerateContent.mockRejectedValue(notFoundErr);

    const res = await agent.post('/api/integrations/generate-description').send({
      name: 'Tailored Cotton Shirt',
    });
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('GEMINI_MODEL_NOT_FOUND');
    expect(res.body.error.message).toBe('Failed to generate description.');

    delete process.env.GEMINI_TEXT_MODEL;
  });

  it('translates name and description via Azure Translator v3.0 POST with subscription headers', async () => {
    process.env.AZURE_TRANSLATOR_KEY = 'fake-azure-key';
    process.env.AZURE_TRANSLATOR_REGION = 'centralindia';
    const agent = await loginUser();

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify([
          { translations: [{ text: 'Camisa de lino', to: 'es' }] },
          { translations: [{ text: 'Tejida a mano.', to: 'es' }] },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const res = await agent.post('/api/integrations/translate').send({
      name: 'Linen Shirt',
      description: 'Handwoven.',
      sourceLang: 'en',
      targetLang: 'es',
    });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      sourceLang: 'en',
      targetLang: 'es',
      languageName: 'Spanish',
      translatedName: 'Camisa de lino',
      translatedDescription: 'Tejida a mano.',
      provider: 'azure-translator-v3',
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toBe(
      'https://api.cognitive.microsofttranslator.com/translate?api-version=3.0&to=es&from=en',
    );
    const headers = init?.headers as Record<string, string>;
    expect(headers['Ocp-Apim-Subscription-Key']).toBe('fake-azure-key');
    expect(headers['Ocp-Apim-Subscription-Region']).toBe('centralindia');
    expect(JSON.parse(String(init?.body))).toEqual([
      { Text: 'Linen Shirt' },
      { Text: 'Handwoven.' },
    ]);
  });
});
