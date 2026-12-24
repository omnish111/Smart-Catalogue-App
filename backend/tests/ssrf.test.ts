import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { UserModel } from '../src/models/user.model';
import { isBlockedIp, validateExternalHttpUrl } from '../src/utils/ssrf';

const app = createApp();

describe('SSRF protection for URL-based image enhancement', () => {
  afterEach(() => {
    delete process.env.GEMINI_API_KEY;
  });

  it('blocks private, loopback, link-local, metadata, and IPv6 local IP ranges', () => {
    const blocked = [
      '127.0.0.1',
      '10.0.0.1',
      '172.16.0.1',
      '192.168.1.10',
      '169.254.169.254',
      '0.0.0.0',
      '100.64.0.1',
      '::1',
      '::ffff:127.0.0.1',
      'fc00::1',
      'fe80::1',
    ];
    for (const ip of blocked) {
      expect(isBlockedIp(ip)).toBe(true);
    }

    expect(isBlockedIp('93.184.216.34')).toBe(false);
    expect(isBlockedIp('8.8.8.8')).toBe(false);
  });

  it('rejects non-HTTP schemes, localhost, internal domains, and embedded credentials', () => {
    const invalidUrls = [
      'file:///etc/passwd',
      'ftp://example.com/image.png',
      'http://localhost:5000/secret.png',
      'http://127.0.0.1/secret.png',
      'http://169.254.169.254/latest/meta-data/',
      'http://metadata.google.internal/computeMetadata/v1/',
      'http://service.local/photo.jpg',
      'https://user:pass@example.com/photo.jpg',
    ];
    for (const url of invalidUrls) {
      expect(() => validateExternalHttpUrl(url)).toThrow();
    }

    expect(validateExternalHttpUrl('https://example.com/product.jpg').hostname).toBe('example.com');
  });

  it('returns 400 when enhance-image receives an SSRF URL', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'fake-account-id';
    process.env.CLOUDFLARE_API_TOKEN = 'fake-cf-token';
    const passwordHash = await bcrypt.hash('Password123!', 4);
    await UserModel.create({
      name: 'SSRF Tester',
      email: 'ssrf@example.com',
      passwordHash,
      role: 'user',
      isActive: true,
    });

    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({
      email: 'ssrf@example.com',
      password: 'Password123!',
    });

    const res = await agent.post('/api/integrations/enhance-image').send({
      mode: 'enhance',
      imageUrl: 'http://169.254.169.254/latest/meta-data/',
      preset: 'studio_lighting',
    });

    expect(res.status).toBe(400);
    expect(res.body.error.severity).toBe('error');
  });
});
