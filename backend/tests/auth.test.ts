import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { AUTH_COOKIE_NAME } from '../src/config/constants';
import { UserModel } from '../src/models/user.model';

const app = createApp();

describe('Health & Authentication API', () => {
  it('returns API status on GET /', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      name: 'Catalogue App API',
      status: 'ok',
      health: '/api/health',
    });
  });

  it('returns health status and integration configuration flags', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('connected');
    expect(res.body.storageProvider).toBe('local');
    expect(res.body.integrations).toMatchObject({
      geminiImage: { configured: false, model: expect.any(String) },
      cloudflareImage: { configured: false, model: expect.any(String) },
      geminiText: { configured: false, model: expect.any(String) },
      azureTranslator: { configured: false },
      imagekit: { configured: false },
    });
  });

  it('returns unified 404 error payload for unknown API routes', async () => {
    const res = await request(app).get('/api/nonexistent-endpoint');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: {
        code: 'ROUTE_NOT_FOUND',
        message: expect.any(String),
        severity: 'error',
      },
    });
  });

  it('registers a user, forces role="user", sets HttpOnly SameSite=Lax cookie, and hides passwordHash', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Alice Maker',
        email: 'ALICE@Example.com',
        password: 'StrongPassword123!',
        role: 'admin', // Must be ignored!
        isActive: false, // Must be ignored!
      });

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({
      name: 'Alice Maker',
      email: 'alice@example.com',
      role: 'user',
      isActive: true,
    });
    expect(res.body.user.passwordHash).toBeUndefined();

    const setCookie = res.headers['set-cookie'] as unknown as string[] | undefined;
    expect(setCookie?.some((c) => c.startsWith(`${AUTH_COOKIE_NAME}=`))).toBe(true);
    expect(setCookie?.some((c) => c.includes('HttpOnly') && c.includes('SameSite=Lax'))).toBe(true);
  });

  it('rejects duplicate registration with 409', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Bob Builder',
      email: 'bob@example.com',
      password: 'Password123!',
    });

    const dup = await request(app).post('/api/auth/register').send({
      name: 'Bob Two',
      email: 'bob@example.com',
      password: 'Password123!',
    });

    expect(dup.status).toBe(409);
    expect(dup.body.error.severity).toBe('error');
    expect(dup.body.error.code).toBe('EMAIL_IN_USE');
  });

  it('supports login, /me, PATCH /me, change-password, logout, and rejects inactive accounts', async () => {
    const agent = request.agent(app);

    const reg = await agent.post('/api/auth/register').send({
      name: 'Clara Stone',
      email: 'clara@example.com',
      password: 'OldPassword123!',
    });
    expect(reg.status).toBe(201);

    const meRes = await agent.get('/api/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('clara@example.com');

    const patchRes = await agent.patch('/api/auth/me').send({
      name: 'Clara Vance',
      role: 'admin', // Must be stripped
    });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.user.name).toBe('Clara Vance');
    expect(patchRes.body.user.role).toBe('user');

    const pwdRes = await agent.post('/api/auth/change-password').send({
      currentPassword: 'OldPassword123!',
      newPassword: 'NewPassword456!',
    });
    expect(pwdRes.status).toBe(200);
    expect(pwdRes.body.message).toBe('Password updated successfully.');

    const logoutRes = await agent.post('/api/auth/logout');
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.body.message).toBe('Signed out successfully.');

    const unauthMe = await agent.get('/api/auth/me');
    expect(unauthMe.status).toBe(401);

    const missingUser = await agent.post('/api/auth/login').send({
      email: 'nobody@example.com',
      password: 'OldPassword123!',
    });
    expect(missingUser.status).toBe(404);
    expect(missingUser.body.error.code).toBe('USER_NOT_FOUND');
    expect(missingUser.body.error.message).toBe('No account found with this email address.');

    const badLogin = await agent.post('/api/auth/login').send({
      email: 'clara@example.com',
      password: 'OldPassword123!',
    });
    expect(badLogin.status).toBe(401);
    expect(badLogin.body.error.code).toBe('INVALID_PASSWORD');
    expect(badLogin.body.error.message).toBe('Incorrect password. Please try again.');

    const goodLogin = await agent.post('/api/auth/login').send({
      email: 'clara@example.com',
      password: 'NewPassword456!',
    });
    expect(goodLogin.status).toBe(200);

    // Deactivate user in DB and confirm active session & login are blocked
    await UserModel.findByIdAndUpdate(reg.body.user.id, { isActive: false });

    const blockedMe = await agent.get('/api/auth/me');
    expect(blockedMe.status).toBe(403);

    const blockedLogin = await request(app).post('/api/auth/login').send({
      email: 'clara@example.com',
      password: 'NewPassword456!',
    });
    expect(blockedLogin.status).toBe(403);
    expect(blockedLogin.body.error.code).toBe('ACCOUNT_INACTIVE');
  });

  it('invalidates prior JWT cookies on change-password while keeping the current caller signed in', async () => {
    const browserA = request.agent(app);
    const browserB = request.agent(app);

    const reg = await browserA.post('/api/auth/register').send({
      name: 'David Token',
      email: 'david@example.com',
      password: 'Password123!',
    });
    expect(reg.status).toBe(201);

    // Second active session with the same user (old tokenVersion)
    const loginB = await browserB.post('/api/auth/login').send({
      email: 'david@example.com',
      password: 'Password123!',
    });
    expect(loginB.status).toBe(200);

    // Change password from browserA
    const pwdChange = await browserA.post('/api/auth/change-password').send({
      currentPassword: 'Password123!',
      newPassword: 'UpdatedPassword999!',
    });
    expect(pwdChange.status).toBe(200);

    // Fresh cookie issued to browserA still works
    const meA = await browserA.get('/api/auth/me');
    expect(meA.status).toBe(200);

    // Old session cookie in browserB is rejected with 401
    const meB = await browserB.get('/api/auth/me');
    expect(meB.status).toBe(401);
    expect(meB.body.error.code).toBe('INVALID_TOKEN');
  });

  it('returns 413 PAYLOAD_TOO_LARGE for oversized JSON request bodies (> 1 MB)', async () => {
    const huge = 'x'.repeat(1_200_000);
    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send({ email: 'a@b.com', password: huge });

    expect(res.status).toBe(413);
    expect(res.body).toEqual({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: expect.any(String),
        severity: 'error',
      },
    });
  });
});
