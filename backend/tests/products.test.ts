import bcrypt from 'bcryptjs';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { UserModel } from '../src/models/user.model';

const app = createApp();

// Minimal valid 1x1 PNG buffer
const TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63f8cfc0f01f00050001ff89993d1d0000000049454e44ae426082',
  'hex',
);

async function loginAs(email: string, role: 'admin' | 'user', name = 'User') {
  const password = 'Password123!';
  const passwordHash = await bcrypt.hash(password, 4);
  const user = await UserModel.create({ name, email, passwordHash, role, isActive: true });
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email, password });
  return { user, agent };
}

describe('Products CRUD, Ownership, Translations & Upload', () => {
  it('validates integer priceCents and supports search, filtering, sorting, categories, and stats', async () => {
    const { agent } = await loginAs('owner@example.com', 'user', 'Owner One');

    const badPrice = await agent.post('/api/products').send({
      name: 'Float Mug',
      category: 'Kitchen',
      description: 'Should fail validation.',
      priceCents: 19.99,
      stock: 5,
    });
    expect(badPrice.status).toBe(400);
    expect(badPrice.body.error.fieldErrors?.priceCents).toBeDefined();

    const p1 = await agent.post('/api/products').send({
      name: 'Amber Glass Carafe',
      sku: 'SKU-1',
      category: 'Kitchen',
      description: 'Handblown carafe',
      priceCents: 4500,
      stock: 20,
      status: 'active',
      tags: ['glass', 'kitchen'],
    });
    expect(p1.status).toBe(201);

    const p2 = await agent.post('/api/products').send({
      name: 'Wool Desk Mat',
      sku: 'SKU-2',
      category: 'Office',
      description: 'Merino felt mat',
      priceCents: 7200,
      stock: 4, // lowStock
      status: 'active',
    });
    expect(p2.status).toBe(201);

    const p3 = await agent.post('/api/products').send({
      name: 'Draft Tray',
      category: 'Kitchen',
      description: 'Upcoming oak tray',
      priceCents: 3100,
      stock: 2, // lowStock
      status: 'draft',
    });
    expect(p3.status).toBe(201);

    // Add valid translation to p1
    const transRes = await agent.post(`/api/products/${p1.body.product.id}/translations`).send({
      languageCode: 'gu',
      name: 'એમ્બર ગ્લાસ કેરાફ',
      description: 'હાથથી બનાવેલ કાચનો કેરાફ',
    });
    expect(transRes.status).toBe(200);
    expect(transRes.body.product.translations).toHaveLength(1);

    const listRes = await agent.get('/api/products?sort=price_desc&page=1&limit=12');
    expect(listRes.status).toBe(200);
    expect(listRes.body.items.map((p: { priceCents: number }) => p.priceCents)).toEqual([
      7200, 4500, 3100,
    ]);
    expect(listRes.body.stats).toEqual({
      total: 3,
      active: 2,
      lowStock: 2,
      translated: 1,
    });

    const filtered = await agent.get('/api/products?category=Kitchen&status=active&search=amber');
    expect(filtered.status).toBe(200);
    expect(filtered.body.items).toHaveLength(1);
    expect(filtered.body.items[0].name).toBe('Amber Glass Carafe');

    const cats = await agent.get('/api/products/categories');
    expect(cats.status).toBe(200);
    expect(cats.body.categories).toEqual(['Kitchen', 'Office']);
  });

  it('enforces owner-or-admin checks on updates, deletes, and translations', async () => {
    const { agent: owner } = await loginAs('p-owner@example.com', 'user', 'Owner');
    const { agent: otherUser } = await loginAs('p-other@example.com', 'user', 'Other');
    const { agent: admin } = await loginAs('p-admin@example.com', 'admin', 'Admin');

    const created = await owner.post('/api/products').send({
      name: 'Ceramic Bowl',
      category: 'Dining',
      description: 'Matte glazed bowl',
      priceCents: 2900,
      stock: 12,
    });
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
      name: 'Bol en céramique',
      description: 'Bol émaillé mat',
    });
    expect(addTrans.status).toBe(200);
    expect(addTrans.body.product.translations).toHaveLength(1);

    const delTrans = await owner.delete(`/api/products/${productId}/translations/fr`);
    expect(delTrans.status).toBe(200);
    expect(delTrans.body.product.translations).toHaveLength(0);

    // Admin can update and delete another user's product
    const adminPatch = await admin.patch(`/api/products/${productId}`).send({ priceCents: 3200 });
    expect(adminPatch.status).toBe(200);
    expect(adminPatch.body.product.priceCents).toBe(3200);

    const adminDel = await admin.delete(`/api/products/${productId}`);
    expect(adminDel.status).toBe(200);
    expect(adminDel.body.message).toBe('Product deleted.');
  });

  it('uploads valid PNG images locally, serves them with CORP header, and rejects invalid file types', async () => {
    const { agent } = await loginAs('uploader@example.com', 'user');

    const badUpload = await agent
      .post('/api/products/upload-image')
      .attach('image', Buffer.from('not an image'), {
        filename: 'fake.txt',
        contentType: 'text/plain',
      });
    expect(badUpload.status).toBe(400);
    expect(badUpload.body.error.code).toBe('INVALID_FILE_TYPE');

    const okUpload = await agent
      .post('/api/products/upload-image')
      .attach('image', TINY_PNG, {
        filename: 'sample.png',
        contentType: 'image/png',
      });
    expect(okUpload.status).toBe(200);
    expect(okUpload.body.storageProvider).toBe('local');
    expect(okUpload.body.storageKey).toMatch(/\.png$/);
    expect(okUpload.body.url).toContain(`/uploads/${okUpload.body.storageKey}`);

    const staticRes = await request(app).get(`/uploads/${okUpload.body.storageKey}`);
    expect(staticRes.status).toBe(200);
    expect(staticRes.headers['cross-origin-resource-policy']).toBe('cross-origin');
  });

  it('persists image metadata & enforces upload provenance against cross-user imageStorageKey IDOR', async () => {
    const { agent: alice } = await loginAs('alice-img@example.com', 'user', 'Alice');
    const { agent: bob } = await loginAs('bob-img@example.com', 'user', 'Bob');

    const upload1 = await alice
      .post('/api/products/upload-image')
      .attach('image', TINY_PNG, { filename: 'alice.png', contentType: 'image/png' });
    expect(upload1.status).toBe(200);

    const upload2 = await alice
      .post('/api/products/upload-image')
      .attach('image', TINY_PNG, { filename: 'alice-orig.png', contentType: 'image/png' });
    expect(upload2.status).toBe(200);

    // Reject data:image/svg+xml; URLs now that safeImageUrlSchema only allows http(s), /uploads/, /samples/*.svg
    const badSvgData = await alice.post('/api/products').send({
      name: 'SVG Data Product',
      category: 'Test',
      description: 'Should be rejected',
      priceCents: 1000,
      imageUrl: 'data:image/svg+xml;utf8,%3Csvg%3E%3C/svg%3E',
    });
    expect(badSvgData.status).toBe(400);

    // Allow /samples/<slug>.svg path
    const sampleProduct = await alice.post('/api/products').send({
      name: 'Sample SVG Product',
      category: 'Test',
      description: 'Valid sample path',
      priceCents: 1500,
      imageUrl: '/samples/wireless-headphones.svg',
    });
    expect(sampleProduct.status).toBe(201);

    // Bob cannot attach Alice's uploaded storageKey (IDOR blocked with 403)
    const idorAttempt = await bob.post('/api/products').send({
      name: 'Stolen Image Product',
      category: 'Test',
      description: 'Cross-user key attach attempt',
      priceCents: 2000,
      imageUrl: upload1.body.url,
      imageStorageKey: upload1.body.storageKey,
      imageStorageProvider: 'local',
    });
    expect(idorAttempt.status).toBe(403);
    expect(idorAttempt.body.error.code).toBe('IMAGE_KEY_FORBIDDEN');

    // Alice creates product with her own keys and enhanced metadata
    const created = await alice.post('/api/products').send({
      name: 'Enhanced Studio Kettle',
      category: 'Kitchen',
      description: 'Studio photographed kettle',
      priceCents: 8900,
      stock: 5,
      imageUrl: upload1.body.url,
      imageStorageKey: upload1.body.storageKey,
      imageStorageProvider: 'local',
      originalImageUrl: upload2.body.url,
      originalImageStorageKey: upload2.body.storageKey,
      originalImageStorageProvider: 'local',
      imageIsEnhanced: true,
      imagePreset: 'studio_lighting',
      imageModel: 'gemini-nano-banana-2.1',
    });
    expect(created.status).toBe(201);
    expect(created.body.product).toMatchObject({
      imageIsEnhanced: true,
      imagePreset: 'studio_lighting',
      imageModel: 'gemini-nano-banana-2.1',
      originalImageStorageProvider: 'local',
    });

    const fetched = await alice.get(`/api/products/${created.body.product.id}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.product).toMatchObject({
      imageIsEnhanced: true,
      imagePreset: 'studio_lighting',
      imageModel: 'gemini-nano-banana-2.1',
      originalImageStorageProvider: 'local',
    });

    // PATCH updating imageIsEnhanced / imagePreset / imageModel persists and cleans up replaced old key
    const upload3 = await alice
      .post('/api/products/upload-image')
      .attach('image', TINY_PNG, { filename: 'alice-v2.png', contentType: 'image/png' });
    expect(upload3.status).toBe(200);

    const patched = await alice.patch(`/api/products/${created.body.product.id}`).send({
      imageUrl: upload3.body.url,
      imageStorageKey: upload3.body.storageKey,
      imageStorageProvider: 'local',
      imagePreset: 'clean_white_bg',
      imageIsEnhanced: true,
      imageModel: 'gemini-3.1-flash-image',
    });
    expect(patched.status).toBe(200);
    expect(patched.body.product).toMatchObject({
      imageStorageKey: upload3.body.storageKey,
      imageIsEnhanced: true,
      imagePreset: 'clean_white_bg',
      imageModel: 'gemini-3.1-flash-image',
      originalImageStorageProvider: 'local',
    });

    // Replaced upload1 file should be cleaned up from /uploads/
    const removedRes = await request(app).get(`/uploads/${upload1.body.storageKey}`);
    expect(removedRes.status).toBe(404);
  });

  it('safely lists, reads, updates, and deletes products whose owner user was deleted', async () => {
    const { user: owner, agent: ownerAgent } = await loginAs(
      'deleted-owner@example.com',
      'user',
      'Soon Deleted',
    );
    const { agent: admin } = await loginAs('orphan-admin@example.com', 'admin', 'Admin');

    const created = await ownerAgent.post('/api/products').send({
      name: 'Orphaned Lamp',
      category: 'Lighting',
      description: 'Owned by a user who will be removed.',
      priceCents: 4900,
      stock: 3,
    });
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
});
