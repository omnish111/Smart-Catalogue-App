import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach } from 'vitest';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-only-jwt-secret-key-at-least-32-chars';
process.env.STORAGE_PROVIDER = 'local';
delete process.env.GEMINI_API_KEY;
delete process.env.GEMINI_IMAGE_MODEL;
delete process.env.GEMINI_TEXT_MODEL;
delete process.env.CLOUDFLARE_ACCOUNT_ID;
delete process.env.CLOUDFLARE_API_TOKEN;
delete process.env.CLOUDFLARE_IMAGE_MODEL;
delete process.env.AZURE_TRANSLATOR_KEY;
delete process.env.AZURE_TRANSLATOR_REGION;
delete process.env.AZURE_TRANSLATOR_ENDPOINT;
delete process.env.IMAGEKIT_PUBLIC_KEY;
delete process.env.IMAGEKIT_PRIVATE_KEY;
delete process.env.IMAGEKIT_URL_ENDPOINT;

const testUploadDir = path.join(os.tmpdir(), `catalogue-app-test-uploads-${process.pid}`);
process.env.LOCAL_UPLOAD_DIR = testUploadDir;

let mongoServer: MongoMemoryServer | undefined;

function detectSystemMongod(): string | undefined {
  if (process.env.MONGOMS_SYSTEM_BINARY && fs.existsSync(process.env.MONGOMS_SYSTEM_BINARY)) {
    return process.env.MONGOMS_SYSTEM_BINARY;
  }
  const candidates = [
    'C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe',
    'C:\\Program Files\\MongoDB\\Server\\7.0\\bin\\mongod.exe',
    '/usr/bin/mongod',
    '/usr/local/bin/mongod',
    '/opt/homebrew/bin/mongod',
  ];
  return candidates.find((candidate) => fs.existsSync(candidate));
}

beforeAll(async () => {
  await fsPromises.mkdir(testUploadDir, { recursive: true });

  if (process.env.MONGODB_TEST_URI) {
    await mongoose.connect(process.env.MONGODB_TEST_URI);
    return;
  }

  const systemBinary = detectSystemMongod();
  mongoServer = await MongoMemoryServer.create({
    binary: systemBinary ? { systemBinary } : { version: '8.0.4' },
  });
  const uri = mongoServer.getUri('catalogue_app_test');
  await mongoose.connect(uri);
});

beforeEach(async () => {
  const collections = mongoose.connection.collections;
  for (const collection of Object.values(collections)) {
    await collection.deleteMany({});
  }
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) {
    await mongoServer.stop();
  }
  await fsPromises.rm(testUploadDir, { recursive: true, force: true }).catch(() => undefined);
});
