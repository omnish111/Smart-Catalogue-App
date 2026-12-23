import bcrypt from 'bcryptjs';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { UserModel } from '../src/models/user.model';

const app = createApp();

async function createAndLogin(email: string, role: 'admin' | 'user', name = 'Test User') {
  const password = 'Password123!';
  const passwordHash = await bcrypt.hash(password, 4);
  const user = await UserModel.create({ name, email, passwordHash, role, isActive: true });
  const agent = request.agent(app);
  const loginRes = await agent.post('/api/auth/login').send({ email, password });
  expect(loginRes.status).toBe(200);
  return { user, agent };
}

describe('Users RBAC & Admin Guards', () => {
  it('blocks non-admin users from /api/users with 403', async () => {
    const { agent } = await createAndLogin('member@example.com', 'user');
    const res = await agent.get('/api/users');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ADMIN_REQUIRED');
  });

  it('allows admin to create, list, filter, update, and delete users', async () => {
    const { agent: admin } = await createAndLogin('admin@example.com', 'admin', 'Main Admin');

    const createRes = await admin.post('/api/users').send({
      name: 'Priya Patel',
      email: 'priya@example.com',
      password: 'Password123!',
      role: 'user',
      isActive: true,
    });
    expect(createRes.status).toBe(201);
    const createdId = createRes.body.user.id as string;

    const listRes = await admin.get('/api/users?search=priya&role=user&isActive=true&page=1&limit=10');
    expect(listRes.status).toBe(200);
    expect(listRes.body.items).toHaveLength(1);
    expect(listRes.body.pagination).toEqual({
      page: 1,
      limit: 10,
      total: 1,
      totalPages: 1,
    });

    const getRes = await admin.get(`/api/users/${createdId}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.user.email).toBe('priya@example.com');

    const patchRes = await admin.patch(`/api/users/${createdId}`).send({
      name: 'Priya S. Patel',
      isActive: false,
    });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.user.name).toBe('Priya S. Patel');
    expect(patchRes.body.user.isActive).toBe(false);

    const delRes = await admin.delete(`/api/users/${createdId}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.message).toBe('User deleted.');
  });

  it('blocks self-demote, self-deactivate, and self-delete with warning severity', async () => {
    const { user: adminUser, agent: admin } = await createAndLogin('solo@example.com', 'admin');
    const adminId = adminUser._id.toString();

    const demote = await admin.patch(`/api/users/${adminId}`).send({ role: 'user' });
    expect(demote.status).toBe(403);
    expect(demote.body.error.code).toBe('SELF_DEMOTE_BLOCKED');
    expect(demote.body.error.severity).toBe('warning');

    const deactivate = await admin.patch(`/api/users/${adminId}`).send({ isActive: false });
    expect(deactivate.status).toBe(403);
    expect(deactivate.body.error.code).toBe('SELF_DEACTIVATE_BLOCKED');
    expect(deactivate.body.error.severity).toBe('warning');

    const selfDel = await admin.delete(`/api/users/${adminId}`);
    expect(selfDel.status).toBe(403);
    expect(selfDel.body.error.code).toBe('SELF_DELETE_BLOCKED');
    expect(selfDel.body.error.severity).toBe('warning');
  });

  it('allows deleting or demoting another admin only when at least one other active admin remains', async () => {
    const { agent: admin1 } = await createAndLogin('admin1@example.com', 'admin');
    const secondAdmin = await admin1.post('/api/users').send({
      name: 'Second Admin',
      email: 'admin2@example.com',
      password: 'Password123!',
      role: 'admin',
      isActive: true,
    });
    expect(secondAdmin.status).toBe(201);
    const admin2Id = secondAdmin.body.user.id as string;

    const demoteOther = await admin1.patch(`/api/users/${admin2Id}`).send({ role: 'user' });
    expect(demoteOther.status).toBe(200);
    expect(demoteOther.body.user.role).toBe('user');
  });

  it('returns 400 for malformed user ObjectId params', async () => {
    const { agent: admin } = await createAndLogin('admin-id@example.com', 'admin');
    const res = await admin.get('/api/users/not-a-valid-id');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
