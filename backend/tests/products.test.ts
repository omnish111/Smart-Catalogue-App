import bcrypt from 'bcryptjs';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { ProductModel } from '../src/models/product.model';
import { UserModel } from '../src/models/user.model';

const app = createApp();

// Minimal valid 1x1 PNG buffer
const TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63f8cfc0f01f00050001ff89993d1d0000000049454e44ae426082',
  'hex',
);

// Minimal valid JPEG header (>= 12 bytes for magic-byte validation)
const TINY_JPG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
  Buffer.from('JFIF\0\x01\x01\x00\x00\x01\x00\x01\x00\x00', 'binary'),
]);

// Minimal WebP header (RIFF....WEBP)
const TINY_WEBP = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 \x18\x00\x00\x00', 'binary');

function validProductPayload(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Classic Cotton Shirt',
    gender: 'Male',
    material: 'Cotton',
    category: 'Shirt',
    description: 'Breathable everyday woven cotton shirt.',
    priceCents: 149900,
    stock: 10,
    status: 'active',
    images: [{ imageUrl: '/samples/cotton-shirt.svg', isPrimary: true }],
    ...overrides,
  };
}

async function loginAs(email: string, role: 'admin' | 'user', name = 'User') {
  const password = 'Password123!';
  const passwordHash = await bcrypt.hash(password, 4);
  const user = await UserModel.create({ name, email, passwordHash, role, isActive: true });
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email, password });
  return { user, agent };
}

describe('Products CRUD, Ownership, Translations & Upload', () => {
  it('validates integer priceCents and supports search, gender/category/material filtering, sorting, categories, and stats', async () => {
    const { agent } = await loginAs('owner@example.com', 'user', 'Owner One');

    const badPrice = await agent.post('/api/products').send(
      validProductPayload({
        name: 'Float Price Kurta',
        priceCents: 19.99,
        stock: 5,
      }),
    );
    expect(badPrice.status).toBe(400);
    expect(badPrice.body.error.fieldErrors?.priceCents).toBeDefined();

    const p1 = await agent.post('/api/products').send(
      validProductPayload({
        name: 'Linen Summer Shirt',
        sku: 'SKU-1',
        gender: 'Male',
        material: 'Linen',
        category: 'Shirt',
        description: 'Lightweight tailored linen shirt',
        priceCents: 249900,
        stock: 20,
        status: 'active',
        tags: ['linen', 'summer'],
      }),
    );
    expect(p1.status).toBe(201);

    const p2 = await agent.post('/api/products').send(
      validProductPayload({
        name: 'Banarasi Silk Sari',
        sku: 'SKU-2',
        gender: 'Female',
        material: 'Silk',
        category: 'Saris',
        description: 'Handwoven festive silk sari',
        priceCents: 499900,
        stock: 4, // lowStock
        status: 'active',
      }),
    );
    expect(p2.status).toBe(201);

    const p3 = await agent.post('/api/products').send(
      validProductPayload({
        name: 'Non-active Cotton Tee',
        gender: 'Male',
        material: 'Cotton',
        category: 'T-shirt',
        description: 'Upcoming organic cotton tee',
        priceCents: 89900,
        stock: 2, // lowStock
        status: 'non_active',
      }),
    );
    expect(p3.status).toBe(201);

    // Add valid translation to p1
    const transRes = await agent.post(`/api/products/${p1.body.product.id}/translations`).send({
      languageCode: 'gu',
      name: 'લિનન સમર શર્ટ',
      description: 'હળવું અને આરામદાયક લિનન શર્ટ',
    });
    expect(transRes.status).toBe(200);
    expect(transRes.body.product.translations).toHaveLength(1);

    // Main catalogue shows ONLY active products (non_active & archived hidden)
    const listRes = await agent.get('/api/products?sort=price_desc&page=1&limit=12');
    expect(listRes.status).toBe(200);
    expect(listRes.body.items.map((p: { priceCents: number }) => p.priceCents)).toEqual([
      499900, 249900,
    ]);
    expect(listRes.body.stats).toEqual({
      total: 2,
      active: 2,
      lowStock: 1,
      translated: 1,
    });

    // My products shows ALL statuses including non_active
    const mineAllRes = await agent.get('/api/products?mine=true&sort=price_desc&page=1&limit=12');
    expect(mineAllRes.status).toBe(200);
    expect(mineAllRes.body.items.map((p: { priceCents: number }) => p.priceCents)).toEqual([
      499900, 249900, 89900,
    ]);
    expect(mineAllRes.body.stats).toEqual({
      total: 3,
      active: 2,
      lowStock: 2,
      translated: 1,
    });

    const filtered = await agent.get('/api/products?category=Shirt&status=active&search=linen');
    expect(filtered.status).toBe(200);
    expect(filtered.body.items).toHaveLength(1);
    expect(filtered.body.items[0].name).toBe('Linen Summer Shirt');

    const byMaterialSearch = await agent.get('/api/products?search=silk');
    expect(byMaterialSearch.status).toBe(200);
    expect(byMaterialSearch.body.items).toHaveLength(1);
    expect(byMaterialSearch.body.items[0].material).toBe('Silk');

    const byGender = await agent.get('/api/products?gender=Female');
    expect(byGender.status).toBe(200);
    expect(byGender.body.items).toHaveLength(1);
    expect(byGender.body.items[0].gender).toBe('Female');

    const cats = await agent.get('/api/products/categories');
    expect(cats.status).toBe(200);
    expect(cats.body.categories).toEqual(['Saris', 'Shirt', 'T-shirt']);
  });

  it('enforces required fields (gender, material, category, description <= 1000, 1..10 images) on create and update', async () => {
    const { agent } = await loginAs('validation@example.com', 'user', 'Validator');

    const invalidCreateCases: Array<{ label: string; payload: Record<string, unknown> }> = [
      { label: 'missing name', payload: validProductPayload({ name: '' }) },
      { label: 'missing gender', payload: validProductPayload({ gender: undefined }) },
      { label: 'invalid gender', payload: validProductPayload({ gender: 'Unisex' }) },
      { label: 'missing material', payload: validProductPayload({ material: '' }) },
      { label: 'missing category', payload: validProductPayload({ category: '' }) },
      { label: 'missing description', payload: validProductPayload({ description: '' }) },
      {
        label: 'description > 1000 chars',
        payload: validProductPayload({ description: 'a'.repeat(1001) }),
      },
      { label: 'missing priceCents', payload: validProductPayload({ priceCents: undefined }) },
      {
        label: 'missing images and imageUrl',
        payload: validProductPayload({ images: undefined, imageUrl: undefined }),
      },
      { label: 'empty images array', payload: validProductPayload({ images: [] }) },
      {
        label: '> 10 images',
        payload: validProductPayload({
          images: Array.from({ length: 11 }, (_, idx) => ({
            imageUrl: `/samples/img-${idx}.svg`,
            isPrimary: idx === 0,
          })),
        }),
      },
    ];

    for (const testCase of invalidCreateCases) {
      const res = await agent.post('/api/products').send(testCase.payload);
      expect(res.status, `Expected 400 for ${testCase.label}`).toBe(400);
    }

    // Accepts exact 1000-char description and 10 images, normalizing single primary image, with optional sku omitted
    const maxValid = await agent.post('/api/products').send(
      validProductPayload({
        gender: 'Female',
        material: 'Organic Cotton',
        category: 'Childwear',
        description: 'x'.repeat(1000),
        images: Array.from({ length: 10 }, (_, idx) => ({
          imageUrl: `/samples/img-${idx}.svg`,
          isPrimary: false,
        })),
      }),
    );
    expect(maxValid.status).toBe(201);
    expect(maxValid.body.product.sku).toBeUndefined();
    expect(maxValid.body.product.description).toHaveLength(1000);
    expect(maxValid.body.product.images).toHaveLength(10);
    expect(maxValid.body.product.images.filter((i: { isPrimary: boolean }) => i.isPrimary)).toHaveLength(1);
    expect(maxValid.body.product.images[0].isPrimary).toBe(true);

    // Also verify minimal frontend create payload (omitted optional sku + minimal images item { imageUrl, isPrimary: true })
    const minimalCreate = await agent.post('/api/products').send({
      name: 'Minimalist Linen Dress',
      gender: 'Female',
      material: 'Linen',
      category: 'Dress',
      description: 'Light summer linen dress.',
      priceCents: 249900,
      stock: 5,
      status: 'active',
      images: [{ imageUrl: 'https://example.com/linen-dress.jpg', isPrimary: true }],
    });
    expect(minimalCreate.status).toBe(201);
    expect(minimalCreate.body.product.sku).toBeUndefined();
    expect(minimalCreate.body.product.images).toHaveLength(1);
    expect(minimalCreate.body.product.images[0]).toMatchObject({
      imageUrl: 'https://example.com/linen-dress.jpg',
      isPrimary: true,
    });

    const productId = maxValid.body.product.id as string;

    // Update validation rejects > 1000 description, invalid gender, 0 images, and > 10 images
    expect(
      (await agent.patch(`/api/products/${productId}`).send({ description: 'y'.repeat(1001) })).status,
    ).toBe(400);
    expect((await agent.patch(`/api/products/${productId}`).send({ gender: 'Other' })).status).toBe(400);
    expect((await agent.patch(`/api/products/${productId}`).send({ images: [] })).status).toBe(400);
    expect(
      (
        await agent.patch(`/api/products/${productId}`).send({
          images: Array.from({ length: 11 }, (_, idx) => ({
            imageUrl: `/samples/item-${idx}.svg`,
            isPrimary: idx === 0,
          })),
        })
      ).status,
    ).toBe(400);
  });

  it('enforces owner-or-admin checks on updates, deletes, and translations', async () => {
    const { agent: owner } = await loginAs('p-owner@example.com', 'user', 'Owner');
    const { agent: otherUser } = await loginAs('p-other@example.com', 'user', 'Other');
    const { agent: admin } = await loginAs('p-admin@example.com', 'admin', 'Admin');

    const created = await owner.post('/api/products').send(
      validProductPayload({
        name: 'Embroidered Kurta',
        gender: 'Female',
        material: 'Rayon',
        category: 'Ethnic Wear',
        description: 'Everyday embroidered rayon kurta',
        priceCents: 189900,
        stock: 12,
      }),
    );
    expect(created.status).toBe(201);
    const productId = created.body.product.id as string;

    const otherPatch = await otherUser.patch(`/api/products/${productId}`).send({ name: 'Hijacked' });
    expect(otherPatch.status).toBe(403);

    const otherDel = await otherUser.delete(`/api/products/${productId}`);
    expect(otherDel.status).toBe(403);

    const otherTrans = await otherUser.post(`/api/products/${productId}/translations`).send({
      languageCode: 'es',
      description: 'No permitido',
    });
    expect(otherTrans.status).toBe(403);

    // Unsupported language rejected with 400
    const badLang = await owner.post(`/api/products/${productId}/translations`).send({
      languageCode: 'de',
      description: 'Nicht erlaubt',
    });
    expect(badLang.status).toBe(400);

    // Owner can upsert & delete translation
    const addTrans = await owner.post(`/api/products/${productId}/translations`).send({
      languageCode: 'fr',
      name: 'Kurta brodé',
      description: 'Kurta en rayonne brodé au quotidien',
    });
    expect(addTrans.status).toBe(200);
    expect(addTrans.body.product.translations).toHaveLength(1);

    const delTrans = await owner.delete(`/api/products/${productId}/translations/fr`);
    expect(delTrans.status).toBe(200);
    expect(delTrans.body.product.translations).toHaveLength(0);

    // Admin can update and delete another user's product
    const adminPatch = await admin.patch(`/api/products/${productId}`).send({ priceCents: 210000 });
    expect(adminPatch.status).toBe(200);
    expect(adminPatch.body.product.priceCents).toBe(210000);

    const adminDel = await admin.delete(`/api/products/${productId}`);
    expect(adminDel.status).toBe(200);
    expect(adminDel.body.message).toBe('Product deleted.');
  });

  it('allows JPG/JPEG and PNG uploads up to 10 MB, serves them with CORP header, and rejects > 10 MB, WebP, and non-images', async () => {
    const { agent } = await loginAs('uploader@example.com', 'user');

    const badUpload = await agent
      .post('/api/products/upload-image')
      .attach('image', Buffer.from('not an image'), {
        filename: 'fake.txt',
        contentType: 'text/plain',
      });
    expect(badUpload.status).toBe(400);
    expect(badUpload.body.error.code).toBe('INVALID_FILE_TYPE');

    // WebP rejected with 400
    const webpUpload = await agent
      .post('/api/products/upload-image')
      .attach('image', TINY_WEBP, {
        filename: 'photo.webp',
        contentType: 'image/webp',
      });
    expect(webpUpload.status).toBe(400);
    expect(webpUpload.body.error.code).toBe('INVALID_FILE_TYPE');

    // JPEG accepted (.jpg / .jpeg)
    const jpgUpload = await agent
      .post('/api/products/upload-image')
      .attach('image', TINY_JPG, {
        filename: 'shirt.jpeg',
        contentType: 'image/jpeg',
      });
    expect(jpgUpload.status).toBe(200);
    expect(jpgUpload.body.storageKey).toMatch(/\.jpg$/);

    // PNG accepted (> 5 MB and <= 10 MB proves 10 MB limit)
    const sixMbPng = Buffer.concat([TINY_PNG, Buffer.alloc(6 * 1024 * 1024)]);
    const sixMbUpload = await agent
      .post('/api/products/upload-image')
      .attach('image', sixMbPng, {
        filename: 'large-garment.png',
        contentType: 'image/png',
      });
    expect(sixMbUpload.status).toBe(200);
    expect(sixMbUpload.body.storageProvider).toBe('local');
    expect(sixMbUpload.body.storageKey).toMatch(/\.png$/);
    expect(sixMbUpload.body.url).toContain(`/uploads/${sixMbUpload.body.storageKey}`);

    const staticRes = await request(app).get(`/uploads/${sixMbUpload.body.storageKey}`);
    expect(staticRes.status).toBe(200);
    expect(staticRes.headers['cross-origin-resource-policy']).toBe('cross-origin');

    // > 10 MB rejected with 413 FILE_TOO_LARGE
    const overLimitPng = Buffer.concat([TINY_PNG, Buffer.alloc(10 * 1024 * 1024 + 1024)]);
    const overUpload = await agent
      .post('/api/products/upload-image')
      .attach('image', overLimitPng, {
        filename: 'too-big.png',
        contentType: 'image/png',
      });
    expect(overUpload.status).toBe(413);
    expect(overUpload.body.error.code).toBe('FILE_TOO_LARGE');
  });

  it('persists multi-image gallery, preserves images on partial PATCH, clears stale metadata, checks IDOR across all keys, and cleans up removed/deleted keys', async () => {
    const { agent: alice } = await loginAs('alice-img@example.com', 'user', 'Alice');
    const { agent: bob } = await loginAs('bob-img@example.com', 'user', 'Bob');

    const upload1 = await alice
      .post('/api/products/upload-image')
      .attach('image', TINY_PNG, { filename: 'alice-1.png', contentType: 'image/png' });
    const upload2 = await alice
      .post('/api/products/upload-image')
      .attach('image', TINY_PNG, { filename: 'alice-orig.png', contentType: 'image/png' });
    const upload3 = await alice
      .post('/api/products/upload-image')
      .attach('image', TINY_JPG, { filename: 'alice-sec.jpg', contentType: 'image/jpeg' });
    const upload4 = await alice
      .post('/api/products/upload-image')
      .attach('image', TINY_PNG, { filename: 'alice-new-primary.png', contentType: 'image/png' });
    const bobUpload = await bob
      .post('/api/products/upload-image')
      .attach('image', TINY_PNG, { filename: 'bob.png', contentType: 'image/png' });

    expect([upload1.status, upload2.status, upload3.status, upload4.status, bobUpload.status]).toEqual([
      200, 200, 200, 200, 200,
    ]);

    // Reject data:image/svg+xml; URLs
    const badSvgData = await alice.post('/api/products').send(
      validProductPayload({
        name: 'SVG Data Product',
        imageUrl: 'data:image/svg+xml;utf8,%3Csvg%3E%3C/svg%3E',
        images: undefined,
      }),
    );
    expect(badSvgData.status).toBe(400);

    // Allow legacy imageUrl fallback with /samples/<slug>.svg path (synthesizes 1-item images[])
    const sampleProduct = await alice.post('/api/products').send(
      validProductPayload({
        name: 'Sample SVG Dress',
        gender: 'Female',
        material: 'Cotton',
        category: 'Dress',
        images: undefined,
        imageUrl: '/samples/cotton-dress.svg',
      }),
    );
    expect(sampleProduct.status).toBe(201);
    expect(sampleProduct.body.product.images).toHaveLength(1);
    expect(sampleProduct.body.product.images[0]).toMatchObject({
      imageUrl: '/samples/cotton-dress.svg',
      isPrimary: true,
    });

    // Bob cannot attach Alice's uploaded storageKey in images[] (IDOR blocked with 403)
    const idorAttempt = await bob.post('/api/products').send(
      validProductPayload({
        name: 'Stolen Gallery Product',
        images: [
          { imageUrl: bobUpload.body.url, imageStorageKey: bobUpload.body.storageKey, imageStorageProvider: 'local', isPrimary: true },
          { imageUrl: upload1.body.url, imageStorageKey: upload1.body.storageKey, imageStorageProvider: 'local', isPrimary: false },
        ],
      }),
    );
    expect(idorAttempt.status).toBe(403);
    expect(idorAttempt.body.error.code).toBe('IMAGE_KEY_FORBIDDEN');

    // Alice creates multi-image product with enhanced primary + non-enhanced secondary
    const created = await alice.post('/api/products').send(
      validProductPayload({
        name: 'Festive Silk Kurta',
        gender: 'Male',
        material: 'Silk',
        category: 'Shirt',
        priceCents: 349900,
        stock: 5,
        images: [
          {
            id: 'img-primary',
            imageUrl: upload1.body.url,
            imageStorageKey: upload1.body.storageKey,
            imageStorageProvider: 'local',
            originalImageUrl: upload2.body.url,
            originalImageStorageKey: upload2.body.storageKey,
            originalImageStorageProvider: 'local',
            imageIsEnhanced: true,
            imagePreset: 'studio_lighting',
            imageModel: 'gemini-nano-banana-2.1',
            isPrimary: true,
          },
          {
            id: 'img-secondary',
            imageUrl: upload3.body.url,
            imageStorageKey: upload3.body.storageKey,
            imageStorageProvider: 'local',
            imageIsEnhanced: false,
            isPrimary: false,
          },
        ],
      }),
    );
    expect(created.status).toBe(201);
    const productId = created.body.product.id as string;
    expect(created.body.product.images).toHaveLength(2);
    expect(created.body.product).toMatchObject({
      imageUrl: upload1.body.url,
      imageStorageKey: upload1.body.storageKey,
      imageIsEnhanced: true,
      imagePreset: 'studio_lighting',
      imageModel: 'gemini-nano-banana-2.1',
      originalImageStorageProvider: 'local',
    });

    // Partial PATCH { stock: 9 } must preserve images[] and all top-level image metadata
    const stockPatch = await alice.patch(`/api/products/${productId}`).send({ stock: 9 });
    expect(stockPatch.status).toBe(200);
    expect(stockPatch.body.product.stock).toBe(9);
    expect(stockPatch.body.product.images).toHaveLength(2);
    expect(stockPatch.body.product).toMatchObject({
      imageUrl: upload1.body.url,
      imageStorageKey: upload1.body.storageKey,
      imageIsEnhanced: true,
      imagePreset: 'studio_lighting',
      imageModel: 'gemini-nano-banana-2.1',
      originalImageStorageKey: upload2.body.storageKey,
    });

    // IDOR check on PATCH across gallery originalImageStorageKey
    const patchIdor = await alice.patch(`/api/products/${productId}`).send({
      images: [
        {
          imageUrl: upload4.body.url,
          imageStorageKey: upload4.body.storageKey,
          imageStorageProvider: 'local',
          originalImageUrl: bobUpload.body.url,
          originalImageStorageKey: bobUpload.body.storageKey,
          originalImageStorageProvider: 'local',
          isPrimary: true,
        },
      ],
    });
    expect(patchIdor.status).toBe(403);
    expect(patchIdor.body.error.code).toBe('IMAGE_KEY_FORBIDDEN');

    // Replace gallery with non-enhanced upload4 + retained upload3 -> syncs top-level fields, clears stale metadata, deletes upload1 & upload2
    const galleryPatch = await alice.patch(`/api/products/${productId}`).send({
      images: [
        {
          imageUrl: upload4.body.url,
          imageStorageKey: upload4.body.storageKey,
          imageStorageProvider: 'local',
          imageIsEnhanced: false,
          isPrimary: true,
        },
        {
          imageUrl: upload3.body.url,
          imageStorageKey: upload3.body.storageKey,
          imageStorageProvider: 'local',
          imageIsEnhanced: false,
          isPrimary: false,
        },
      ],
    });
    expect(galleryPatch.status).toBe(200);
    expect(galleryPatch.body.product.images).toHaveLength(2);
    expect(galleryPatch.body.product).toMatchObject({
      imageUrl: upload4.body.url,
      imageStorageKey: upload4.body.storageKey,
      imageStorageProvider: 'local',
      imageIsEnhanced: false,
      imagePreset: null,
      imageModel: null,
      originalImageStorageProvider: null,
    });
    expect(galleryPatch.body.product.originalImageUrl).toBeUndefined();
    expect(galleryPatch.body.product.originalImageStorageKey).toBeUndefined();

    // Removed keys (upload1 & upload2) cleaned up; retained keys (upload3 & upload4) still exist
    expect((await request(app).get(`/uploads/${upload1.body.storageKey}`)).status).toBe(404);
    expect((await request(app).get(`/uploads/${upload2.body.storageKey}`)).status).toBe(404);
    expect((await request(app).get(`/uploads/${upload3.body.storageKey}`)).status).toBe(200);
    expect((await request(app).get(`/uploads/${upload4.body.storageKey}`)).status).toBe(200);

    // Deleting product cleans up ALL remaining gallery keys (upload3 & upload4)
    const delRes = await alice.delete(`/api/products/${productId}`);
    expect(delRes.status).toBe(200);
    expect((await request(app).get(`/uploads/${upload3.body.storageKey}`)).status).toBe(404);
    expect((await request(app).get(`/uploads/${upload4.body.storageKey}`)).status).toBe(404);
  });

  it('deserializes legacy MongoDB product records without gender, material, or images[] cleanly', async () => {
    const { user, agent } = await loginAs('legacy-reader@example.com', 'user', 'Legacy Owner');

    const inserted = await ProductModel.collection.insertOne({
      name: 'Legacy Heritage Shawl',
      category: 'Ethnic Wear',
      description: 'Legacy product stored prior to schema update.',
      priceCents: 299900,
      stock: 6,
      status: 'active',
      tags: ['legacy'],
      imageUrl: '/samples/legacy-shawl.svg',
      imageIsEnhanced: true,
      imagePreset: 'studio_lighting',
      imageModel: 'gemini-nano-banana-2.1',
      translations: [],
      ownerId: user._id,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const legacyId = inserted.insertedId.toString();

    const getRes = await agent.get(`/api/products/${legacyId}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.product.gender).toBeNull();
    expect(getRes.body.product.material).toBeNull();
    expect(getRes.body.product.images).toHaveLength(1);
    expect(getRes.body.product.images[0]).toMatchObject({
      id: 'legacy-0',
      imageUrl: '/samples/legacy-shawl.svg',
      imageIsEnhanced: true,
      imagePreset: 'studio_lighting',
      imageModel: 'gemini-nano-banana-2.1',
      isPrimary: true,
    });

    const listRes = await agent.get('/api/products?page=1&limit=12');
    expect(listRes.status).toBe(200);
    const listed = listRes.body.items.find((p: { id: string }) => p.id === legacyId);
    expect(listed).toBeDefined();
    expect(listed.gender).toBeNull();
    expect(listed.material).toBeNull();
    expect(listed.images).toHaveLength(1);
  });

  it('safely lists, reads, updates, and deletes products whose owner user was deleted', async () => {
    const { user: owner, agent: ownerAgent } = await loginAs(
      'deleted-owner@example.com',
      'user',
      'Soon Deleted',
    );
    const { agent: admin } = await loginAs('orphan-admin@example.com', 'admin', 'Admin');

    const created = await ownerAgent.post('/api/products').send(
      validProductPayload({
        name: 'Orphaned Jacket',
        gender: 'Male',
        material: 'Denim',
        category: 'Jacket',
        description: 'Owned by a user who will be removed.',
        priceCents: 499900,
        stock: 3,
      }),
    );
    expect(created.status).toBe(201);
    const productId = created.body.product.id as string;

    // Delete the owner directly (simulating admin deleting a user who owns products)
    await UserModel.findByIdAndDelete(owner._id);

    const listRes = await admin.get('/api/products?sort=newest&page=1&limit=12');
    expect(listRes.status).toBe(200);
    const orphan = listRes.body.items.find((p: { id: string }) => p.id === productId);
    expect(orphan).toBeDefined();
    expect(orphan.ownerId).toBe('');
    expect(orphan.ownerName).toBe('Deleted user');

    const getRes = await admin.get(`/api/products/${productId}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.product.ownerName).toBe('Deleted user');

    const patchRes = await admin.patch(`/api/products/${productId}`).send({ stock: 9 });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.product.stock).toBe(9);

    const delRes = await admin.delete(`/api/products/${productId}`);
    expect(delRes.status).toBe(200);
  });

  it('filters GET /api/products?mine=true to only the authenticated user products and scoped stats', async () => {
    const { agent: alice } = await loginAs('mine-alice@example.com', 'user', 'Alice');
    const { agent: bob } = await loginAs('mine-bob@example.com', 'user', 'Bob');

    const a1 = await alice.post('/api/products').send(
      validProductPayload({ name: 'Alice Kurta', status: 'active', stock: 20 }),
    );
    const b1 = await bob.post('/api/products').send(
      validProductPayload({ name: 'Bob Shirt', status: 'non_active', stock: 2 }),
    );
    expect(a1.status).toBe(201);
    expect(b1.status).toBe(201);

    // Main catalogue hides Bob's non_active product from regular user Alice
    const aliceAll = await alice.get('/api/products');
    expect(aliceAll.body.items).toHaveLength(1);
    expect(aliceAll.body.items[0].name).toBe('Alice Kurta');
    expect(aliceAll.body.stats.total).toBe(1);

    // Admin sees ALL products (including non_active) on main catalogue, can filter by ownerId + status + oldest sort
    const { agent: admin } = await loginAs('admin-filter@example.com', 'admin', 'Admin');
    const adminAll = await admin.get('/api/products?sort=oldest');
    expect(adminAll.status).toBe(200);
    expect(adminAll.body.items.map((p: { name: string }) => p.name)).toEqual([
      'Alice Kurta',
      'Bob Shirt',
    ]);
    expect(adminAll.body.items[1].ownerName).toBe('Bob');
    expect(adminAll.body.items[1].ownerEmail).toBe('mine-bob@example.com');

    const bobOwnerId = b1.body.product.ownerId as string;
    const adminByOwner = await admin.get(`/api/products?ownerId=${bobOwnerId}&status=non_active`);
    expect(adminByOwner.status).toBe(200);
    expect(adminByOwner.body.items).toHaveLength(1);
    expect(adminByOwner.body.items[0].name).toBe('Bob Shirt');

    // Non-owner cannot read Bob's non_active product directly (404)
    const hiddenDetail = await alice.get(`/api/products/${b1.body.product.id}`);
    expect(hiddenDetail.status).toBe(404);

    // Owner sees their own non_active product in ?mine=true and can reactivate anytime
    const bobMine = await bob.get('/api/products?mine=true');
    expect(bobMine.body.items).toHaveLength(1);
    expect(bobMine.body.items[0].status).toBe('non_active');

    const reactivated = await bob
      .patch(`/api/products/${b1.body.product.id}`)
      .send({ status: 'active' });
    expect(reactivated.status).toBe(200);

    const afterReactivate = await alice.get('/api/products');
    expect(afterReactivate.body.items).toHaveLength(2);

    const aliceMine = await alice.get('/api/products?mine=true');
    expect(aliceMine.status).toBe(200);
    expect(aliceMine.body.items).toHaveLength(1);
    expect(aliceMine.body.items[0].name).toBe('Alice Kurta');
    expect(aliceMine.body.stats).toEqual({
      total: 1,
      active: 1,
      lowStock: 0,
      translated: 0,
    });
  });
});
